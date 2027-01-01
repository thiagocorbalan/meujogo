import { IDBDatabase, IDBFactory } from "fake-indexeddb"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { MatchCommand } from "@meujogo/engines"
import type { CommandQueue, GivenCommand } from "../application/command-queue"
import { idOf, PLAYERS } from "../application/testing/example"
import { createDeviceCommandQueue, matchesWithCommands, type QueueOwner } from "./device-command-queue"
import { createMemoryCommandQueue } from "./memory-command-queue"

const OWNER: QueueOwner = { accountId: "u1", slug: "racha", sessionId: idOf(2), matchId: idOf(1) }
const NOW = Date.UTC(2026, 10, 10)
const DAY_MS = 24 * 60 * 60 * 1000
const goal: MatchCommand = { type: "goal", clientEventId: idOf(5), playedS: 60, seenPauses: [idOf(7)], playerId: PLAYERS.ANA, isPenalty: false }
const given = (command: MatchCommand = goal, fields: Partial<GivenCommand> = {}): GivenCommand => ({ command, givenAtMs: 1, givenAtWallMs: NOW, ...fields })
const undoOf = (number: number): MatchCommand => ({ type: "undo", targetId: idOf(number) })

beforeEach(() => {
  vi.stubGlobal("indexedDB", new IDBFactory())
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const settledRequest = <Result>(request: IDBRequest<Result>) =>
  new Promise<Result>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error("failed"))
  })
const openDatabase = (version?: number) => settledRequest(indexedDB.open("meujogo-match", version))
async function stored(): Promise<Record<string, unknown>[]> {
  const database = await openDatabase()
  const records = await settledRequest(database.transaction("commands").objectStore("commands").getAll())
  database.close()
  return records as Record<string, unknown>[]
}
async function store(record: unknown): Promise<void> {
  const database = await openDatabase()
  await settledRequest(database.transaction("commands", "readwrite").objectStore("commands").put(record))
  database.close()
}

describe.each([
  ["on the device", () => createDeviceCommandQueue(OWNER)],
  ["in memory", createMemoryCommandQueue],
])("a queue %s", (_, create) => {
  test("gives the commands back in order, without the ones that were settled", async () => {
    const queue = create()
    const first = await queue.append(given())
    const second = await queue.append(given(undoOf(5)))
    const third = await queue.append(given(undoOf(6)))
    expect(await queue.read()).toEqual({ pending: [first, second, third], rejected: [] })
    await queue.settle([first.key, third.key])

    expect(await queue.read()).toEqual({ pending: [second], rejected: [] })
  })

  test("sets a rejected one apart, without its dependents, until the person is told", async () => {
    const queue = create()
    const one = await queue.append(given())
    const undo = await queue.append(given(undoOf(5)))
    const other = await queue.append(given(undoOf(6)))
    await queue.reject(one.key, "not_found", [undo.key])
    expect(await queue.read()).toEqual({ pending: [other], rejected: [{ ...one, code: "not_found" }] })
    await queue.dismissRejected([one.key])

    expect(await queue.read()).toEqual({ pending: [other], rejected: [] })
  })
})

describe("what is on the device", () => {
  test("is still there for the app opened again, as it was given", async () => {
    const ofGame = given(goal, { gameStartsAt: "2026-11-10T23:00:00.000Z" })
    await createDeviceCommandQueue(OWNER).append(ofGame)
    await createDeviceCommandQueue(OWNER).append(given())
    const { pending } = await createDeviceCommandQueue(OWNER).read()

    expect(pending).toEqual([{ ...ofGame, key: 1 }, { ...given(), key: 2 }])
  })

  test.each<[string, Partial<QueueOwner>]>([
    ["another account", { accountId: "u2" }],
    ["another match", { matchId: idOf(3) }],
  ])("is not for %s, which does not take it out either", async (_, other) => {
    await createDeviceCommandQueue(OWNER).append(given())
    const theirs = createDeviceCommandQueue({ ...OWNER, ...other })
    expect(await theirs.read()).toEqual({ pending: [], rejected: [] })
    await theirs.append(given(undoOf(5)))

    expect((await createDeviceCommandQueue(OWNER).read()).pending).toMatchObject([{ command: goal }])
  })

  test("has the three stores from the first version", async () => {
    await createDeviceCommandQueue(OWNER).read()
    const { objectStoreNames, version } = await openDatabase()

    expect([version, ...objectStoreNames]).toEqual([1, "commands", "device", "snapshots"])
  })

  test("never has a field that was not asked for, nor an e-mail for an account", async () => {
    const person = { playerId: PLAYERS.ANA, status: "queued", teamId: null, position: "outfield" } as const
    const change: MatchCommand = {
      type: "substitution",
      ...{ clientEventId: idOf(5), playedS: 60, seenPauses: [] },
      ...{ outPlayerId: PLAYERS.BIA, inPlayerId: PLAYERS.ANA, reason: "none", isTemporary: true },
      squad: { goalkeeperMode: "fixed", reservedGoalkeeperIds: [], players: [person] },
    }
    const withAvatar = { ...change, squad: { ...change.squad, players: [{ ...person, avatarUrl: "https://x.test/a.png" }] } }
    const queue = createDeviceCommandQueue(OWNER)
    await queue.append(given(change))

    await expect(queue.append(given(withAvatar))).rejects.toThrow()
    await expect(createDeviceCommandQueue({ ...OWNER, accountId: "ana@email.com" }).append(given())).rejects.toThrow()
    expect(await stored()).toEqual([{ ...OWNER, ...given(change), refusalCode: null, key: 1 }])
  })

  test.each<[string, object]>([
    ["without the time of the tap", { givenAtWallMs: undefined }],
    ["with an e-mail for its account", { accountId: "ana@email.com" }],
    ["without a match that can be one", { matchId: "" }],
  ])("one %s is thrown away, and the others stay", async (_, fields) => {
    const queue = createDeviceCommandQueue(OWNER)
    const one = await queue.append(given())
    await store({ ...OWNER, ...given(), refusalCode: null, ...fields })
    await matchesWithCommands("u1", NOW)

    expect(await queue.read()).toEqual({ pending: [one], rejected: [] })
    expect(await stored()).toHaveLength(1)
  })

  test("a day of the game that cannot be read does not take the command along", async () => {
    const queue = createDeviceCommandQueue(OWNER)
    await queue.read()
    await store({ ...OWNER, ...given(), refusalCode: null, gameStartsAt: "terça" })

    expect((await queue.read()).pending).toEqual([{ ...given(), key: 1 }])
  })

  test.each<[string, object]>([
    ["a kind", { command: { type: "red_card", playerId: PLAYERS.ANA } }],
    ["a command", { command: undefined }],
    ["a value", { command: { ...goal, isPenalty: "maybe" } }],
  ])("with %s that this version does not know, stays for 7 days without being used", async (_, fields) => {
    const queue = createDeviceCommandQueue(OWNER)
    await queue.read()
    await store({ ...OWNER, ...given(), refusalCode: null, ...fields })
    expect(await matchesWithCommands("u1", NOW)).toEqual([])
    expect(await queue.read()).toEqual({ pending: [], rejected: [] })
    expect(await stored()).toMatchObject([fields])
    await matchesWithCommands("u1", NOW + 8 * DAY_MS)

    expect(await stored()).toEqual([])
  })

  test("what a newer version of the app kept with more in it is used without that, and stays there as it was", async () => {
    const newer = { ...OWNER, ...given({ ...goal, mood: "happy" } as MatchCommand), refusalCode: null, weather: "rain" }
    const queue = createDeviceCommandQueue(OWNER)
    await queue.read()
    await store(newer)
    const { pending } = await queue.read()
    expect(pending).toEqual([{ ...given(), key: 1 }])
    expect(await matchesWithCommands("u1", NOW)).toEqual([OWNER])
    expect(await stored()).toEqual([{ ...newer, key: 1 }])
    await queue.reject(1, "not_found", [])

    expect((await queue.read()).rejected).toEqual([{ ...given(), key: 1, code: "not_found" }])
    expect(await stored()).toEqual([{ ...newer, key: 1, refusalCode: "not_found" }])
  })

  test("tells which matches of the account still have something, and forgets what is over 7 days old", async () => {
    await createDeviceCommandQueue(OWNER).append(given())
    await createDeviceCommandQueue(OWNER).append(given(undoOf(5)))
    await createDeviceCommandQueue({ ...OWNER, accountId: "u2", matchId: idOf(3) }).append(given())
    await createDeviceCommandQueue({ ...OWNER, accountId: "u2", matchId: idOf(4) }).append(given(goal, { givenAtWallMs: NOW - 8 * DAY_MS }))

    expect(await matchesWithCommands("u1", NOW)).toEqual([OWNER])
    expect((await stored()).map(({ matchId }) => matchId)).toEqual([idOf(1), idOf(1), idOf(3)])
  })
})

describe("one with the session of another match", () => {
  const WRONG: QueueOwner = { ...OWNER, sessionId: idOf(9) }

  beforeEach(async () => {
    await createDeviceCommandQueue(OWNER).append(given())
    await createDeviceCommandQueue(WRONG).append(given(undoOf(6)))
  })

  test("goes on its own, to where it says", async () => {
    expect(await matchesWithCommands("u1", NOW)).toEqual([OWNER, WRONG])
  })

  test("is not among the ones of the match", async () => {
    expect((await createDeviceCommandQueue(OWNER).read()).pending).toMatchObject([{ command: goal }])
    expect((await createDeviceCommandQueue(WRONG).read()).pending).toMatchObject([{ command: undoOf(6) }])
  })
})

test("a group that changed its address takes everything along", async () => {
  await createDeviceCommandQueue(OWNER).append(given())
  const renamed = createDeviceCommandQueue({ ...OWNER, slug: "novo" })
  await renamed.append(given(undoOf(5)))

  expect((await renamed.read()).pending).toHaveLength(2)
  expect(await matchesWithCommands("u1", NOW)).toEqual([{ ...OWNER, slug: "novo" }])
})

test("one with another address of the group does not take along the others of its match", async () => {
  await createDeviceCommandQueue(OWNER).append(given())
  await createDeviceCommandQueue(OWNER).append(given(undoOf(5)))
  await createDeviceCommandQueue({ ...OWNER, slug: "outro" }).append(given(undoOf(6)))

  expect(await matchesWithCommands("u1", NOW)).toEqual([OWNER])
})

describe("two tabs", () => {
  test("share one lock for each account and match, and tell each other what changed", async () => {
    const request = vi.fn(async (_: string, send: () => Promise<unknown>) => send())
    vi.stubGlobal("navigator", { locks: { request } })
    const channels: EventTarget[] = []
    vi.stubGlobal("BroadcastChannel", class extends EventTarget {
      readonly name: string
      constructor(name: string) {
        super()
        this.name = name
        channels.push(this)
      }
      postMessage(data: unknown) {
        channels.filter((one) => one !== this && (one as { name?: string }).name === this.name).forEach((one) => one.dispatchEvent(new MessageEvent("message", { data })))
      }
      close() {
        channels.splice(channels.indexOf(this), 1)
      }
    })
    const [queue, other, ofAnother] = [OWNER, OWNER, { ...OWNER, accountId: "u2" }].map(createDeviceCommandQueue)
    const [onChange, onOtherAccount] = [vi.fn(), vi.fn()]
    other!.subscribe(onChange)
    ofAnother!.subscribe(onOtherAccount)
    const { key } = await queue!.append(given())
    await queue!.reject(key, "not_found", [])
    expect(onChange.mock.calls).toEqual([[null], [{ key, code: "not_found" }]])
    expect(onOtherAccount).not.toHaveBeenCalled()

    expect(await queue!.runAsOnlySender(async () => "sent")).toBe("sent")
    await other!.runAsOnlySender(async () => {})
    await ofAnother!.runAsOnlySender(async () => {})
    const [mine, theirs, another] = request.mock.calls.map(([name]) => name)
    expect(theirs).toBe(mine)
    expect(another).not.toBe(mine)
    ofAnother!.close()
    expect(channels).toHaveLength(2)
  })

  test("without locks, or without a way to tell each other, still send", async () => {
    vi.stubGlobal("navigator", {})
    vi.stubGlobal("BroadcastChannel", undefined)

    expect(await createDeviceCommandQueue(OWNER).runAsOnlySender(async () => "sent")).toBe("sent")
  })
})

describe("a lock that the browser denies", () => {
  test("before the turn, does not hold it", async () => {
    vi.stubGlobal("navigator", { locks: { request: () => Promise.reject(new DOMException("denied", "SecurityError")) } })

    expect(await createDeviceCommandQueue(OWNER).runAsOnlySender(async () => "sent")).toBe("sent")
  })

  test("after the turn started, does not repeat it", async () => {
    const send = vi.fn(async () => {})
    const request = async (_: string, run: () => Promise<void>) => {
      await run()
      throw new DOMException("stolen", "AbortError")
    }
    vi.stubGlobal("navigator", { locks: { request } })

    await expect(createDeviceCommandQueue(OWNER).runAsOnlySender(send)).rejects.toThrow("stolen")
    expect(send).toHaveBeenCalledOnce()
  })
})

test("closed, lets the storage go and leaves there what it has", async () => {
  const queue = createDeviceCommandQueue(OWNER)
  await queue.append(given())
  const close = vi.spyOn(IDBDatabase.prototype, "close")
  queue.close()
  await vi.waitFor(() => expect(close).toHaveBeenCalledOnce())

  expect(await stored()).toHaveLength(1)
})

describe("a device that does not help", () => {
  const breakOpening = () => vi.spyOn(indexedDB, "open").mockImplementation(() => {
    throw new DOMException("denied", "SecurityError")
  })

  test.each([
    ["has no storage", () => vi.stubGlobal("indexedDB", undefined)],
    ["forbids it", breakOpening],
  ])("and %s keeps the commands in memory", async (_, breakIt) => {
    breakIt()
    const queue = createDeviceCommandQueue(OWNER)
    const one = await queue.append(given())

    expect(await queue.read()).toEqual({ pending: [one], rejected: [] })
    await expect(matchesWithCommands("u1", NOW)).rejects.toThrow()
  })

  test("and has a storage without the place of the commands keeps them in memory", async () => {
    const request = indexedDB.open("meujogo-match", 1)
    request.onupgradeneeded = () => void request.result.createObjectStore("other")
    ;(await settledRequest(request)).close()
    const queue = createDeviceCommandQueue(OWNER)
    const one = await queue.append(given())

    expect(await queue.read()).toEqual({ pending: [one], rejected: [] })
    await expect(matchesWithCommands("u1", NOW)).rejects.toThrow()
  })

  test("and never opens its storage keeps them in memory after 3 s", async () => {
    vi.useFakeTimers()
    vi.spyOn(indexedDB, "open").mockReturnValue({} as IDBOpenDBRequest)
    const queue = createDeviceCommandQueue(OWNER)
    const appending = queue.append(given())
    await vi.advanceTimersByTimeAsync(3_000)
    const one = await appending

    expect(await queue.read()).toEqual({ pending: [one], rejected: [] })
  })

  test("and never answers a reading gives up on it after 3 s, and reads again when asked", async () => {
    const queue = createDeviceCommandQueue(OWNER)
    const one = await queue.append(given())
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
    const stuck = { objectStore: () => ({ index: () => ({ getAll: () => ({}) }) }), abort: vi.fn() }
    const reading = vi.spyOn(IDBDatabase.prototype, "transaction").mockReturnValueOnce(stuck as unknown as IDBTransaction)
    const onFailed = vi.fn()
    queue.read().catch(onFailed)
    await vi.waitFor(() => expect(reading).toHaveBeenCalled())
    vi.advanceTimersByTime(2_999)
    await Promise.resolve()
    expect(onFailed).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    await vi.waitFor(() => expect(onFailed).toHaveBeenCalledOnce())
    vi.useRealTimers()

    expect(await queue.read()).toEqual({ pending: [one], rejected: [] })
  })

  describe("because another tab holds it", () => {
    let release: () => void

    beforeEach(async () => {
      await createDeviceCommandQueue(OWNER).append(given())
      const database = await openDatabase()
      const commands = database.transaction("commands", "readwrite").objectStore("commands")
      let isHeld = true
      const hold = () => {
        if (isHeld) commands.get(0).onsuccess = hold
        else database.close()
      }
      hold()
      release = () => (isHeld = false)
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
    })

    /** The limit, once the writing got to wait for its turn. */
    async function passLimit() {
      for (let turn = 0; turn < 20; turn += 1) await new Promise((resolve) => setImmediate(resolve))
      vi.advanceTimersByTime(3_000)
    }

    test.each<[string, (queue: CommandQueue) => Promise<unknown>]>([
      ["what is given", (queue) => queue.append(given(undoOf(5)))],
      ["what has its answer", (queue) => queue.settle([1])],
      ["a refusal", (queue) => queue.reject(1, "not_found", [])],
    ])("gives up on writing %s after 3 s, and never writes it", async (_, write) => {
      const queue = createDeviceCommandQueue(OWNER)
      const onFailed = vi.fn()
      write(queue).catch(onFailed)
      await passLimit()
      await vi.waitFor(() => expect(onFailed).toHaveBeenCalledOnce())
      release()
      vi.useRealTimers()

      expect((await createDeviceCommandQueue(OWNER).read()).rejected).toEqual([])
      expect((await stored()).map(({ command }) => command)).toEqual([goal])
    })
  })

  test("and is already finishing the writing when the time is up, which counts as kept", async () => {
    const queue = createDeviceCommandQueue(OWNER)
    await queue.read()
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
    const abort = vi.fn(() => {
      throw new DOMException("committing", "InvalidStateError")
    })
    const finishing = { objectStore: () => ({ add: () => ({ result: 7 }) }), abort, oncomplete: () => {} }
    const start = vi.spyOn(IDBDatabase.prototype, "transaction").mockReturnValueOnce(finishing as unknown as IDBTransaction)
    const appending = queue.append(given())
    await vi.waitFor(() => expect(start).toHaveBeenCalled())
    vi.advanceTimersByTime(3_000)
    expect(abort).toHaveBeenCalledOnce()
    finishing.oncomplete()

    expect(await appending).toMatchObject({ key: 7 })
  })

  /** As the browser does when there is no space left, or when the tab is closed before the end. */
  async function abortNextChange() {
    const database = await openDatabase()
    const prototype = Object.getPrototypeOf(database) as IDBDatabase
    database.close()
    const start = prototype.transaction
    vi.spyOn(prototype, "transaction").mockImplementationOnce(function (this: IDBDatabase, ...asked) {
      const transaction = start.apply(this, asked)
      const commands = transaction.objectStore("commands")
      const add = commands.add.bind(commands)
      vi.spyOn(commands, "add").mockImplementation((record) => {
        const request = add(record)
        request.onsuccess = () => transaction.abort()
        return request
      })
      return transaction
    })
  }

  test("and stops halfway through the writing keeps nothing of it, and says so", async () => {
    const queue = createDeviceCommandQueue(OWNER)
    const first = await queue.append(given())
    await abortNextChange()

    await expect(queue.append(given(undoOf(5)))).rejects.toThrow()
    expect(await createDeviceCommandQueue(OWNER).read()).toEqual({ pending: [first], rejected: [] })
  })

  test("lets a newer version of the app in, and then cannot keep anything more", async () => {
    const queue = createDeviceCommandQueue(OWNER)
    await queue.append(given())
    const newer = await openDatabase(2)
    expect(newer.version).toBe(2)

    await expect(queue.append(given(undoOf(5)))).rejects.toThrow()
  })
})
