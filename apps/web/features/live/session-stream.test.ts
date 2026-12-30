import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { AccessAnswer } from "./live-access"
import { openSessionStream } from "./session-stream"
import { FakeEventSource } from "./test-support"

const SILENCE_MS = 70_000
const MATCH_ID = "77777777-7777-4777-8777-000000000004"

const confirmAccess = vi.fn<(opening: { isRetry: boolean }) => Promise<AccessAnswer>>()
const listener = { onReady: vi.fn(), onUpdate: vi.fn(), onLost: vi.fn() }

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms)
/** Lets the promises that are already answered go on. */
const settle = () => pass(0)
/** The device sleeps: the hour goes on, and no timer runs. */
const sleep = (ms: number) => vi.setSystemTime(Date.now() + ms)

const start = () => openSessionStream({ createSource: () => new FakeEventSource("/events"), confirmAccess, ...listener })

async function open() {
  const stream = start()
  await settle()
  return stream
}

beforeEach(() => {
  vi.useFakeTimers()
  FakeEventSource.opened = []
  confirmAccess.mockResolvedValue("allowed")
  // The longest wait of each try, so that the times of the tests are round.
  vi.spyOn(Math, "random").mockReturnValue(1)
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.resetAllMocks()
})

describe("messages", () => {
  test("tells when the channel is ready and what changed", async () => {
    await open()
    FakeEventSource.last.send("ready")
    FakeEventSource.last.update({ changes: ["session", "match"], matchId: MATCH_ID })

    expect(listener.onReady).toHaveBeenCalledExactlyOnceWith({ isReconnection: false })
    expect(listener.onUpdate).toHaveBeenCalledExactlyOnceWith({ changes: ["session", "match"], matchId: MATCH_ID })
  })

  test.each(["{", "null", "{}", '{"changes":[]}', '{"changes":["elo"]}', '{"changes":["match"],"matchId":"4"}'])(
    "ignores %s and goes on listening",
    async (malformed) => {
      await open()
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
    await open()
    FakeEventSource.last.send("ready")
    await pass(SILENCE_MS - 1)
    expect(FakeEventSource.last.isClosed).toBe(false)

    await pass(1)
    expect(FakeEventSource.last.isClosed).toBe(true)
    expect(listener.onLost).toHaveBeenCalledTimes(1)

    await pass(2_000)
    expect(FakeEventSource.opened).toHaveLength(2)
    FakeEventSource.last.send("ready")
    expect(listener.onReady).toHaveBeenLastCalledWith({ isReconnection: true })
  })

  test("a channel that never gets ready is also silent", async () => {
    await open()
    await pass(SILENCE_MS + 2_000)
    expect(FakeEventSource.opened).toHaveLength(2)
    expect(FakeEventSource.open).toHaveLength(1)
  })

  test.each(["ready", "ping", "update"])("%s is a sign of life", async (type) => {
    await open()
    await pass(SILENCE_MS - 1)
    FakeEventSource.last.send(type)
    await pass(SILENCE_MS - 1)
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
      const failedAt = Date.now()
      FakeEventSource.last.fail()
      while (FakeEventSource.opened.length === opened && Date.now() - failedAt < 60_000) await pass(100)
      waits.push(Date.now() - failedAt)
    }
    return waits
  }

  test("leaves the browser no try of its own", async () => {
    await open()
    FakeEventSource.last.fail()
    expect(FakeEventSource.last.isClosed).toBe(true)
    expect(listener.onLost).toHaveBeenCalledTimes(1)
  })

  test("waits longer at each failure, up to 30 s, and tells only once that it was lost", async () => {
    await open()
    expect(await waitsOf(6)).toEqual([2_000, 4_000, 8_000, 16_000, 30_000, 30_000])
    expect(listener.onLost).toHaveBeenCalledTimes(1)
  })

  test("varies the wait, and never under 1 s", async () => {
    vi.mocked(Math.random).mockReturnValue(0)
    await open()
    expect(await waitsOf(6)).toEqual([1_000, 2_000, 4_000, 8_000, 15_000, 15_000])
  })

  test("goes back to the short wait after a channel that stayed", async () => {
    await open()
    await waitsOf(4)
    FakeEventSource.last.send("ready")
    FakeEventSource.last.send("ping")
    expect(await waitsOf(1)).toEqual([2_000])
  })

  test("a channel that opens and falls at once does not shorten the wait", async () => {
    await open()
    await waitsOf(2)
    FakeEventSource.last.send("ready")
    expect(await waitsOf(1)).toEqual([8_000])
  })

  test("tells of each time that it was lost and came back", async () => {
    await open()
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
  test("is confirmed before each channel, which knows whether it is a new try", async () => {
    start()
    expect(FakeEventSource.opened).toHaveLength(0)
    await settle()
    expect(FakeEventSource.opened).toHaveLength(1)

    FakeEventSource.last.fail()
    await pass(2_000)
    expect(confirmAccess.mock.calls).toEqual([[{ isRetry: false }], [{ isRetry: true }]])
    expect(FakeEventSource.opened).toHaveLength(2)
  })

  test("denied before the first channel, tells that there is none", async () => {
    confirmAccess.mockResolvedValue("denied")
    await open()
    expect(FakeEventSource.opened).toHaveLength(0)
    expect(listener.onLost).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  test("once denied, nothing is tried again, not even when the screen is seen again", async () => {
    const stream = await open()
    confirmAccess.mockResolvedValue("denied")
    FakeEventSource.last.fail()
    await pass(2_000)
    stream.wake()
    await pass(3_600_000)

    expect(confirmAccess).toHaveBeenCalledTimes(2)
    expect(FakeEventSource.opened).toHaveLength(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  test("that could not be read is asked again later, without a channel meanwhile", async () => {
    await open()
    confirmAccess.mockRejectedValueOnce(new Error("offline"))
    FakeEventSource.last.fail()
    await pass(2_000)
    expect(FakeEventSource.opened).toHaveLength(1)

    await pass(4_000)
    expect(confirmAccess).toHaveBeenCalledTimes(3)
    expect(FakeEventSource.opened).toHaveLength(2)
  })
})

describe("wake", () => {
  test("does not wait for the next try", async () => {
    const stream = await open()
    FakeEventSource.last.send("ready")
    FakeEventSource.last.fail()
    stream.wake()
    await settle()
    expect(FakeEventSource.opened).toHaveLength(2)

    await pass(2_000)
    expect(FakeEventSource.opened).toHaveLength(2)
  })

  test("reopens at once a channel that went silent while no timer ran", async () => {
    const stream = await open()
    FakeEventSource.last.send("ready")
    sleep(SILENCE_MS)
    stream.wake()
    await settle()
    expect(FakeEventSource.opened).toHaveLength(2)
    expect(FakeEventSource.open).toHaveLength(1)
  })

  test("keeps a channel that is alive", async () => {
    const stream = await open()
    FakeEventSource.last.send("ready")
    sleep(SILENCE_MS - 1)
    stream.wake()
    await settle()
    expect(FakeEventSource.opened).toHaveLength(1)
    expect(listener.onLost).not.toHaveBeenCalled()
  })

  test("does not shorten the wait after the API refused the channel, which can be for too many tries", async () => {
    const stream = await open()
    FakeEventSource.last.fail()
    await pass(2_000)
    FakeEventSource.last.fail()
    await pass(3_999)
    stream.wake()
    await settle()
    expect(FakeEventSource.opened).toHaveLength(2)

    await pass(1)
    expect(FakeEventSource.opened).toHaveLength(3)
    stream.wake()
    FakeEventSource.last.fail()
    await pass(7_999)
    expect(FakeEventSource.opened).toHaveLength(3)
  })

  test("makes the next wait short again, for when the network is not quite back", async () => {
    const stream = await open()
    FakeEventSource.last.send("ready")
    FakeEventSource.last.fail()
    confirmAccess.mockRejectedValue(new Error("offline"))
    await pass(14_000)
    stream.wake()
    await settle()

    confirmAccess.mockResolvedValue("allowed")
    await pass(2_000)
    expect(FakeEventSource.opened).toHaveLength(2)
  })

  test("while the access is read, makes the wait after it short", async () => {
    const stream = await open()
    FakeEventSource.last.send("ready")
    FakeEventSource.last.fail()
    confirmAccess.mockRejectedValue(new Error("offline"))
    await pass(6_000)
    let failReading: (reason: Error) => void = () => {}
    confirmAccess.mockReturnValueOnce(new Promise((_, reject) => (failReading = reject)))
    await pass(8_000)
    stream.wake()
    failReading(new Error("offline"))
    confirmAccess.mockResolvedValue("allowed")
    await pass(2_000)
    expect(FakeEventSource.opened).toHaveLength(2)
  })

  test("does not ask for the access twice at the same time", async () => {
    const stream = await open()
    FakeEventSource.last.send("ready")
    FakeEventSource.last.fail()
    stream.wake()
    stream.wake()
    await settle()
    expect(confirmAccess).toHaveBeenCalledTimes(2)
    expect(FakeEventSource.opened).toHaveLength(2)
  })
})

describe("close", () => {
  test("closes the channel and leaves no timer", async () => {
    const stream = await open()
    stream.close()
    expect(FakeEventSource.last.isClosed).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
    expect(listener.onLost).not.toHaveBeenCalled()
  })

  test("while it waits to reopen, gives the try up", async () => {
    const stream = await open()
    FakeEventSource.last.fail()
    stream.close()
    stream.wake()
    await pass(60_000)
    expect(confirmAccess).toHaveBeenCalledTimes(1)
    expect(FakeEventSource.opened).toHaveLength(1)
  })

  test.each<[string, () => Promise<AccessAnswer>]>([
    ["allowed", () => Promise.resolve("allowed")],
    ["not known", () => Promise.reject(new Error("offline"))],
  ])("while the access is read, does not reopen when it is %s", async (_, answer) => {
    const stream = await open()
    confirmAccess.mockImplementation(answer)
    FakeEventSource.last.fail()
    stream.wake()
    stream.close()
    await settle()
    expect(FakeEventSource.opened).toHaveLength(1)
    expect(vi.getTimerCount()).toBe(0)
  })
})
