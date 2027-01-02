import { IDBFactory, IDBKeyRange } from "fake-indexeddb"
import { QueryClient } from "@tanstack/react-query"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { ACCESS_QUERY_KEY } from "../../../lib/query-client"
import { groupsAs, SESSION as ACCOUNT } from "../../group-shell/testing"
import { createDeviceCommandQueue } from "../adapters/device-command-queue"
import { activeAccount, readSnapshot, setActiveAccount, writeSnapshot } from "../adapters/device-snapshots"
import { eraseAccount, followErasedAccounts } from "./erased-account"
import { keptCommands } from "./kept-commands"
import { matchWith, PLACE, PLAYERS, SESSION } from "./testing"

const ACCOUNT_ID = ACCOUNT.user.id
const OTHER_ID = "u2"

const queueOf = (accountId: string, matchId = PLACE.matchId) => createDeviceCommandQueue({ accountId, ...PLACE, matchId })
const mark = (accountId: string, matchId?: string) =>
  queueOf(accountId, matchId).append({
    command: { type: "goal", clientEventId: "99999999-9999-4999-8999-000000000101", playedS: 60, seenPauses: [], playerId: PLAYERS.ANA.id, isPenalty: false },
    givenAtMs: 0,
    givenAtWallMs: Date.now(),
  })
const left = async (accountId: string, matchId?: string) => {
  const { pending, rejected } = await queueOf(accountId, matchId).read()
  return pending.length + rejected.length
}

async function keepCopy(accountId: string) {
  await setActiveAccount(accountId)
  await writeSnapshot({
    accountId,
    matchId: PLACE.matchId,
    group: groupsAs("admin")[0]!,
    match: { ...matchWith([]), receivedAtMs: 0, receivedAtWallMs: Date.now() },
    session: SESSION,
    attendance: null,
  })
}

async function hasCopy(accountId: string) {
  await setActiveAccount(accountId)
  return (await readSnapshot(PLACE, { ms: 0, wallMs: Date.now() })) !== null
}

const opened: QueryClient[] = []

function openApp(accountId = ACCOUNT_ID): QueryClient {
  const client = new QueryClient()
  opened.push(client)
  client.setQueryData(ACCESS_QUERY_KEY, { status: "signed_in", account: { ...ACCOUNT.user, id: accountId }, groups: groupsAs("admin") })
  return client
}

beforeEach(() => {
  vi.stubGlobal("indexedDB", new IDBFactory())
  vi.stubGlobal("IDBKeyRange", IDBKeyRange)
  vi.stubGlobal("fetch", () => Promise.reject(new TypeError("Failed to fetch")))
})

afterEach(() => {
  opened.splice(0).forEach((client) => client.clear())
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe("a deleted account", () => {
  test("leaves no command and no copy on the device, in any match", async () => {
    await mark(ACCOUNT_ID)
    await mark(ACCOUNT_ID, "m2")
    const refused = await mark(ACCOUNT_ID, "m3")
    await queueOf(ACCOUNT_ID, "m3").reject(refused.key, "match_not_running", [])
    await keepCopy(ACCOUNT_ID)
    await eraseAccount(openApp(), ACCOUNT_ID)

    expect(await activeAccount()).toBeNull()
    expect(await Promise.all([left(ACCOUNT_ID), left(ACCOUNT_ID, "m2"), left(ACCOUNT_ID, "m3")])).toEqual([0, 0, 0])
    expect(await hasCopy(ACCOUNT_ID)).toBe(false)
  })

  test("takes nothing of another one along", async () => {
    await mark(OTHER_ID)
    await mark(ACCOUNT_ID)
    await keepCopy(ACCOUNT_ID)
    await keepCopy(OTHER_ID)
    await eraseAccount(openApp(), ACCOUNT_ID)

    expect(await activeAccount()).toBe(OTHER_ID)
    expect(await left(OTHER_ID)).toBe(1)
    expect(await hasCopy(OTHER_ID)).toBe(true)
    expect(await hasCopy(ACCOUNT_ID)).toBe(false)
  })

  test("stops what this page was still sending", async () => {
    await mark(ACCOUNT_ID)
    const client = openApp()
    const close = vi.spyOn(keptCommands(client, PLACE, ACCOUNT_ID), "close")
    await eraseAccount(client, ACCOUNT_ID)

    expect(close).toHaveBeenCalledOnce()
  })

  test("does not hold who leaves when the device fails", async () => {
    vi.spyOn(indexedDB, "open").mockImplementation(() => {
      throw new Error("Busy")
    })

    await expect(eraseAccount(openApp(), ACCOUNT_ID)).resolves.toBeUndefined()
  })

  test("does not hold who leaves when the device never answers", async () => {
    vi.useFakeTimers()
    vi.spyOn(indexedDB, "open").mockImplementation(() => ({}) as IDBOpenDBRequest)
    const erasing = eraseAccount(openApp(), ACCOUNT_ID)
    await vi.advanceTimersByTimeAsync(5_000)

    await expect(erasing).resolves.toBeUndefined()
  })
})

describe("the other tab", () => {
  /** What the tab where the account was deleted says, in a page of its own. */
  function hearDeletionOf(accountId: string) {
    const channel = new BroadcastChannel("meujogo-match erased")
    channel.postMessage(accountId)
    channel.close()
  }
  const statusOf = (client: QueryClient) => client.getQueryData<{ status: string }>(ACCESS_QUERY_KEY)?.status

  test("of the same account leaves it, and what it marked meanwhile goes too", async () => {
    const client = openApp()
    const close = vi.spyOn(keptCommands(client, PLACE, ACCOUNT_ID), "close")
    const stop = followErasedAccounts(client)
    await mark(ACCOUNT_ID)
    hearDeletionOf(ACCOUNT_ID)

    await vi.waitFor(() => expect(statusOf(client)).toBe("signed_out"))
    expect(close).toHaveBeenCalledOnce()
    await vi.waitFor(async () => expect(await left(ACCOUNT_ID)).toBe(0))
    stop()
  })

  test("of another account goes on", async () => {
    const [same, other] = [openApp(), openApp(OTHER_ID)]
    const stops = [followErasedAccounts(other), followErasedAccounts(same)]
    hearDeletionOf(ACCOUNT_ID)
    await vi.waitFor(() => expect(statusOf(same)).toBe("signed_out"))

    expect(statusOf(other)).toBe("signed_in")
    stops.forEach((stop) => stop())
  })

  test("is told by the one that deletes, which does not listen to itself", async () => {
    const client = openApp()
    const stop = followErasedAccounts(client)
    const heard = vi.fn()
    const channel = new BroadcastChannel("meujogo-match erased")
    channel.addEventListener("message", ({ data }) => heard(data))
    await eraseAccount(client, ACCOUNT_ID)

    await vi.waitFor(() => expect(heard).toHaveBeenCalledExactlyOnceWith(ACCOUNT_ID))
    expect(statusOf(client)).toBe("signed_in")
    channel.close()
    stop()
  })
})
