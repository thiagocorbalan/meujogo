import { beforeEach, describe, expect, test, vi } from "vitest"
import { openSessionStream, type ReopenAnswer } from "./session-stream"
import { FakeClock, FakeEventSource, settle } from "./test-support"

const SILENCE_MS = 70_000
const MATCH_ID = "77777777-7777-4777-8777-000000000004"

let clock: FakeClock
const confirmAccess = vi.fn<() => Promise<ReopenAnswer>>()
const listener = { onReady: vi.fn(), onUpdate: vi.fn(), onLost: vi.fn() }

/** With the longest wait of each try, so that the times of the tests are round. */
function open(random = 1) {
  return openSessionStream({
    createSource: () => new FakeEventSource("/events"),
    confirmAccess,
    clock,
    random: () => random,
    ...listener,
  })
}

beforeEach(() => {
  FakeEventSource.opened = []
  clock = new FakeClock()
  vi.resetAllMocks()
  confirmAccess.mockResolvedValue("allowed")
})

describe("messages", () => {
  test("tells when the channel is ready and what changed", () => {
    open()
    FakeEventSource.last.send("ready")
    FakeEventSource.last.update({ changes: ["session", "match"], matchId: MATCH_ID })

    expect(listener.onReady).toHaveBeenCalledExactlyOnceWith({ isReconnection: false })
    expect(listener.onUpdate).toHaveBeenCalledExactlyOnceWith({ changes: ["session", "match"], matchId: MATCH_ID })
  })

  test.each(["{", "null", "{}", '{"changes":[]}', '{"changes":["elo"]}', '{"changes":["match"],"matchId":"4"}'])(
    "ignores %s and goes on listening",
    (malformed) => {
      open()
      FakeEventSource.last.send("ready")
      FakeEventSource.last.send("update", malformed)
      expect(listener.onUpdate).not.toHaveBeenCalled()

      FakeEventSource.last.update({ changes: ["teams"] })
      expect(listener.onUpdate).toHaveBeenCalledExactlyOnceWith({ changes: ["teams"] })
      expect(listener.onLost).not.toHaveBeenCalled()
    }
  )
})

describe("silence", () => {
  test("70 s without anything closes the channel and opens another one", async () => {
    open()
    FakeEventSource.last.send("ready")
    await clock.pass(SILENCE_MS - 1)
    expect(FakeEventSource.last.isClosed).toBe(false)

    await clock.pass(1)
    expect(FakeEventSource.last.isClosed).toBe(true)
    expect(listener.onLost).toHaveBeenCalledTimes(1)

    await clock.pass(2_000)
    expect(FakeEventSource.opened).toHaveLength(2)
    FakeEventSource.last.send("ready")
    expect(listener.onReady).toHaveBeenLastCalledWith({ isReconnection: true })
  })

  test("a channel that never gets ready is also silent", async () => {
    open()
    await clock.pass(SILENCE_MS + 2_000)
    expect(FakeEventSource.opened).toHaveLength(2)
    expect(FakeEventSource.open).toHaveLength(1)
  })

  test.each(["ready", "ping", "update"])("%s is a sign of life", async (type) => {
    open()
    await clock.pass(SILENCE_MS - 1)
    FakeEventSource.last.send(type)
    await clock.pass(SILENCE_MS - 1)
    expect(FakeEventSource.last.isClosed).toBe(false)
    expect(FakeEventSource.opened).toHaveLength(1)
  })
})

describe("a lost channel", () => {
  /** How long it takes, after each failure, for another channel to open. */
  async function waitsOf(tries: number): Promise<number[]> {
    const waits: number[] = []
    for (let time = 0; time < tries; time++) {
      const opened = FakeEventSource.opened.length
      const failedAt = clock.now()
      FakeEventSource.last.fail()
      while (FakeEventSource.opened.length === opened && clock.now() - failedAt < 60_000) await clock.pass(100)
      waits.push(clock.now() - failedAt)
    }
    return waits
  }

  test("leaves the browser no try of its own", () => {
    open()
    FakeEventSource.last.fail()
    expect(FakeEventSource.last.isClosed).toBe(true)
    expect(listener.onLost).toHaveBeenCalledTimes(1)
  })

  test("waits longer at each failure, up to 30 s, and tells only once that it was lost", async () => {
    open()
    expect(await waitsOf(6)).toEqual([2_000, 4_000, 8_000, 16_000, 30_000, 30_000])
    expect(listener.onLost).toHaveBeenCalledTimes(1)
  })

  test("varies the wait, and never under 1 s", async () => {
    open(0)
    expect(await waitsOf(6)).toEqual([1_000, 2_000, 4_000, 8_000, 15_000, 15_000])
  })

  test("goes back to the short wait after a channel that stayed", async () => {
    open()
    await waitsOf(4)
    FakeEventSource.last.send("ready")
    FakeEventSource.last.send("ping")
    expect(await waitsOf(1)).toEqual([2_000])
  })

  test("a channel that opens and falls at once does not shorten the wait", async () => {
    open()
    await waitsOf(2)
    FakeEventSource.last.send("ready")
    expect(await waitsOf(1)).toEqual([8_000])
  })

  test("tells of each time that it was lost and came back", async () => {
    open()
    FakeEventSource.last.send("ready")
    for (let time = 0; time < 2; time++) {
      await waitsOf(1)
      FakeEventSource.last.send("ready")
    }
    expect(listener.onLost).toHaveBeenCalledTimes(2)
    expect(listener.onReady.mock.calls).toEqual([
      [{ isReconnection: false }],
      [{ isReconnection: true }],
      [{ isReconnection: true }],
    ])
  })
})

describe("the access", () => {
  test("is confirmed before each new channel, and not before the first one", async () => {
    open()
    expect(confirmAccess).not.toHaveBeenCalled()
    FakeEventSource.last.fail()
    await clock.pass(2_000)
    expect(confirmAccess).toHaveBeenCalledTimes(1)
    expect(FakeEventSource.opened).toHaveLength(2)
  })

  test("once denied, nothing is tried again, not even when the screen is seen again", async () => {
    confirmAccess.mockResolvedValue("denied")
    const stream = open()
    FakeEventSource.last.fail()
    await clock.pass(2_000)
    stream.wake()
    await clock.pass(3_600_000)

    expect(confirmAccess).toHaveBeenCalledTimes(1)
    expect(FakeEventSource.opened).toHaveLength(1)
    expect(clock.pendingTimers).toBe(0)
  })

  test("that could not be read is asked again later, without a channel meanwhile", async () => {
    confirmAccess.mockRejectedValueOnce(new Error("offline"))
    open()
    FakeEventSource.last.fail()
    await clock.pass(2_000)
    expect(FakeEventSource.opened).toHaveLength(1)

    await clock.pass(4_000)
    expect(confirmAccess).toHaveBeenCalledTimes(2)
    expect(FakeEventSource.opened).toHaveLength(2)
  })
})

describe("wake", () => {
  test("does not wait for the next try", async () => {
    const stream = open()
    FakeEventSource.last.fail()
    stream.wake()
    await settle()
    expect(FakeEventSource.opened).toHaveLength(2)

    await clock.pass(2_000)
    expect(FakeEventSource.opened).toHaveLength(2)
  })

  test("reopens at once a channel that went silent while no timer ran", async () => {
    const stream = open()
    FakeEventSource.last.send("ready")
    clock.sleep(SILENCE_MS)
    stream.wake()
    await settle()
    expect(FakeEventSource.opened).toHaveLength(2)
    expect(FakeEventSource.open).toHaveLength(1)
  })

  test("keeps a channel that is alive", async () => {
    const stream = open()
    FakeEventSource.last.send("ready")
    clock.sleep(SILENCE_MS - 1)
    stream.wake()
    await settle()
    expect(FakeEventSource.opened).toHaveLength(1)
    expect(listener.onLost).not.toHaveBeenCalled()
  })

  test("does not ask for the access twice at the same time", async () => {
    const stream = open()
    FakeEventSource.last.fail()
    stream.wake()
    stream.wake()
    await settle()
    expect(confirmAccess).toHaveBeenCalledTimes(1)
    expect(FakeEventSource.opened).toHaveLength(2)
  })
})

describe("close", () => {
  test("closes the channel and leaves no timer", () => {
    open().close()
    expect(FakeEventSource.last.isClosed).toBe(true)
    expect(clock.pendingTimers).toBe(0)
    expect(listener.onLost).not.toHaveBeenCalled()
  })

  test("while it waits to reopen, gives the try up", async () => {
    const stream = open()
    FakeEventSource.last.fail()
    stream.close()
    stream.wake()
    await clock.pass(60_000)
    expect(confirmAccess).not.toHaveBeenCalled()
    expect(FakeEventSource.opened).toHaveLength(1)
  })

  test.each<[string, () => Promise<ReopenAnswer>]>([
    ["allowed", () => Promise.resolve("allowed")],
    ["not known", () => Promise.reject(new Error("offline"))],
  ])("while the access is read, does not reopen when it is %s", async (_, answer) => {
    confirmAccess.mockImplementation(answer)
    const stream = open()
    FakeEventSource.last.fail()
    stream.wake()
    stream.close()
    await settle()
    expect(FakeEventSource.opened).toHaveLength(1)
    expect(clock.pendingTimers).toBe(0)
  })
})
