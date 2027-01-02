import { IDBFactory } from "fake-indexeddb"
import { QueryClient } from "@tanstack/react-query"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { ReactElement } from "react"
import type { MatchCommand } from "@meujogo/engines"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { received } from "../../../lib/device-clock"
import { ACCESS_QUERY_KEY } from "../../../lib/query-client"
import { forgetSignedOutAccount } from "../../access/sign-out"
import { groupsAs, SESSION as ACCOUNT } from "../../group-shell/testing"
import { refusal } from "../../players/test-support"
import { sessionQuery } from "../../sessions/session-queries"
import { createDeviceCommandQueue } from "../adapters/device-command-queue"
import { holdNotices, keptCommands, sendBeforeLeaving, sendLeftCommands } from "./kept-commands"
import { matchQuery } from "./match-queries"
import { matchWith, PLACE, PLAYERS, SESSION } from "./testing"

const auth = vi.hoisted(() => ({ getSession: vi.fn() }))
vi.mock("../../../lib/auth-client", () => ({ authClient: auth }))

const ACCOUNT_ID = ACCOUNT.user.id

/** What is ready gets its turn. */
const turn = () => new Promise((resolve) => setTimeout(resolve))

const opened: QueryClient[] = []

afterEach(() => {
  opened.splice(0).forEach((client) => client.clear())
  toast.dismiss()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function openApp(accountId = ACCOUNT_ID): QueryClient {
  const client = new QueryClient()
  opened.push(client)
  const account = { ...ACCOUNT.user, id: accountId }
  client.setQueryData(ACCESS_QUERY_KEY, { status: "signed_in", account, groups: groupsAs("admin") })
  auth.getSession.mockResolvedValue({ data: { ...ACCOUNT, user: account }, error: null })
  return client
}

test("are the same each time that the match opens, and only for that match and account", () => {
  const client = new QueryClient()
  const commands = keptCommands(client, PLACE, ACCOUNT_ID)

  expect(keptCommands(client, PLACE, ACCOUNT_ID)).toBe(commands)
  expect(keptCommands(client, { ...PLACE, matchId: "m2" }, ACCOUNT_ID)).not.toBe(commands)
  expect(keptCommands(client, PLACE, "u2")).not.toBe(commands)
})

test("go away with the data of the account", () => {
  const client = new QueryClient()
  const commands = keptCommands(client, PLACE, ACCOUNT_ID)
  const close = vi.spyOn(commands, "close")
  forgetSignedOutAccount(client)

  expect(close).toHaveBeenCalledOnce()
  expect(keptCommands(client, PLACE, ACCOUNT_ID)).not.toBe(commands)
})

test("take along the day of the game", async () => {
  vi.stubGlobal("indexedDB", new IDBFactory())
  const client = openApp()
  client.setQueryData(matchQuery(PLACE).queryKey, received(matchWith([])))
  client.setQueryData(sessionQuery(PLACE.slug, PLACE.sessionId).queryKey, { ...SESSION, changeover: null })
  const commands = keptCommands(client, PLACE, ACCOUNT_ID)
  await vi.waitFor(() => expect(commands.getQueueStatus()).toBe("ready"))
  commands.submit({ type: "goal", playerId: PLAYERS.ANA.id, isPenalty: false })

  expect(commands.getOutbox().unsent).toMatchObject([{ gameStartsAt: SESSION.startsAt }])
})

describe("before the account leaves", () => {
  const goal: MatchCommand = { type: "goal", clientEventId: "99999999-9999-4999-8999-000000000101", playedS: 60, seenPauses: [], playerId: PLAYERS.ANA.id, isPenalty: false }
  const mark = () => createDeviceCommandQueue({ accountId: ACCOUNT_ID, ...PLACE }).append({ command: goal, givenAtMs: 0, givenAtWallMs: Date.now() })
  const left = () => createDeviceCommandQueue({ accountId: ACCOUNT_ID, ...PLACE }).read()
  const notices = () => toast.getToasts().map((shown) => ("title" in shown ? (shown.title as ReactElement<{ children: string }>).props.children : null))
  const REFUSED = "1 lance não entrou: a partida já tinha acabado."
  /** What the API says of a command. Nothing else can be read. */
  let answer: () => Response | Promise<Response>
  const readMatch = vi.fn()
  /** The match was asked for the names of a notice, which is then either told or held. */
  async function reachNotice() {
    await vi.waitFor(() => expect(readMatch).toHaveBeenCalled())
    await turn()
  }

  beforeEach(() => {
    vi.stubGlobal("indexedDB", new IDBFactory())
    vi.stubGlobal("fetch", async (_: unknown, init?: RequestInit) => {
      if (init?.method === "POST") return answer()
      readMatch()
      throw new TypeError("Failed to fetch")
    })
    readMatch.mockClear()
    answer = () => refusal(409, "match_not_running", "Essa partida já acabou.")
  })

  async function leaveWithRefusal() {
    await mark()
    const client = openApp()
    const stay = holdNotices(client)
    expect(await sendBeforeLeaving(client, ACCOUNT_ID)).toMatchObject({ count: 0, isKnown: true })
    await reachNotice()
    return { client, stay }
  }

  test("what is refused is told only when the same account is back", async () => {
    await leaveWithRefusal()
    await sendLeftCommands(openApp("u2"), "u2")
    await turn()
    expect(notices()).toEqual([])
    void sendLeftCommands(openApp(), ACCOUNT_ID)

    await vi.waitFor(() => expect(notices()).toEqual([REFUSED]))
    await vi.waitFor(async () => expect((await left()).rejected).toEqual([]))
  })

  test("what is refused is told right away to who stays", async () => {
    const { stay } = await leaveWithRefusal()
    expect(notices()).toEqual([])
    stay()

    await vi.waitFor(() => expect(notices()).toEqual([REFUSED]))
  })

  const showPage = (persisted: boolean) => window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted }))

  test("what is refused is not told because the page was still opening", async () => {
    await mark()
    const client = openApp()
    holdNotices(client)
    showPage(false)
    await sendBeforeLeaving(client, ACCOUNT_ID)
    await reachNotice()

    expect(notices()).toEqual([])
  })

  test("what is refused is told in the page that the browser brings back, once the account is in again", async () => {
    const { client } = await leaveWithRefusal()
    showPage(false)
    showPage(true)
    client.removeQueries({ queryKey: ["match-commands"] })
    void sendLeftCommands(client, ACCOUNT_ID)

    await vi.waitFor(() => expect(notices()).toEqual([REFUSED]))
  })

  test("what stopped for the sign-in is tried again", async () => {
    await mark()
    const client = openApp()
    answer = () => refusal(401, "unauthenticated", "Entre.")
    void sendLeftCommands(client, ACCOUNT_ID)
    await vi.waitFor(() => expect(keptCommands(client, PLACE, ACCOUNT_ID).getOutbox().state).toBe("signed_out"))
    answer = () => refusal(409, "match_not_running", "Essa partida já acabou.")

    expect(await sendBeforeLeaving(client, ACCOUNT_ID)).toMatchObject({ count: 0, isKnown: true })
  })

  test("a device that fails to be read is asked again", async () => {
    await mark()
    answer = () => Promise.reject(new TypeError("Failed to fetch"))
    vi.spyOn(indexedDB, "open").mockImplementationOnce(() => {
      throw new Error("Busy")
    })

    expect(await sendBeforeLeaving(openApp(), ACCOUNT_ID)).toEqual({ count: 1, isKnown: true, refusals: [] })
  })

  test("what is refused on the way is part of the answer, before anybody is told", async () => {
    await mark()
    const client = openApp()
    holdNotices(client)
    const { refusals } = await sendBeforeLeaving(client, ACCOUNT_ID)

    expect(refusals).toEqual([{ ids: [expect.any(String)], text: REFUSED }])
    expect(notices()).toEqual([])
  })

  test("so is what had been refused before, and is still to be told", async () => {
    await leaveWithRefusal()
    const again = openApp()
    holdNotices(again)

    expect((await sendBeforeLeaving(again, ACCOUNT_ID)).refusals.map(({ text }) => text)).toEqual([REFUSED])
  })

  test("a refusal that was told is not part of the next answer", async () => {
    await mark()
    const client = openApp()
    await sendBeforeLeaving(client, ACCOUNT_ID)
    await vi.waitFor(async () => expect((await left()).rejected).toEqual([]))

    expect((await sendBeforeLeaving(client, ACCOUNT_ID)).refusals).toEqual([])
  })

  test("what was marked in another tab and refused through this one is part of the answer", async () => {
    answer = () => Promise.reject(new TypeError("Failed to fetch"))
    const client = openApp()
    await mark()
    await sendBeforeLeaving(client, ACCOUNT_ID)
    await createDeviceCommandQueue({ accountId: ACCOUNT_ID, ...PLACE }).append({
      command: { ...goal, clientEventId: "99999999-9999-4999-8999-000000000102" },
      givenAtMs: 0,
      givenAtWallMs: Date.now(),
    })
    answer = () => refusal(409, "match_not_running", "Essa partida já acabou.")
    holdNotices(client)

    expect((await sendBeforeLeaving(client, ACCOUNT_ID)).refusals).toEqual([
      { ids: [expect.any(String), expect.any(String)], text: "2 lances não entraram: a partida já tinha acabado." },
    ])
  })

  test("a device without a place to keep anything has nothing", async () => {
    vi.stubGlobal("indexedDB", undefined)

    expect(await sendBeforeLeaving(openApp(), ACCOUNT_ID)).toMatchObject({ count: 0, isKnown: true })
  })

  test("what another account left is neither counted nor sent", async () => {
    await mark()

    expect(await sendBeforeLeaving(openApp("u2"), "u2")).toMatchObject({ count: 0, isKnown: true })
    expect((await left()).pending).toHaveLength(1)
  })

  test("what another tab marked meanwhile is counted", async () => {
    answer = () => Promise.reject(new TypeError("Failed to fetch"))
    const client = openApp()
    await mark()
    expect(await sendBeforeLeaving(client, ACCOUNT_ID)).toEqual({ count: 1, isKnown: true, refusals: [] })
    await createDeviceCommandQueue({ accountId: ACCOUNT_ID, ...PLACE }).append({
      command: { ...goal, clientEventId: "99999999-9999-4999-8999-000000000102" },
      givenAtMs: 0,
      givenAtWallMs: Date.now(),
    })

    expect(await sendBeforeLeaving(client, ACCOUNT_ID)).toEqual({ count: 2, isKnown: true, refusals: [] })
  })

  test("a device that cannot be read loses nothing, and does not pass for an empty one", async () => {
    await mark()
    const opening = vi.spyOn(indexedDB, "open").mockImplementation(() => {
      throw new Error("Busy")
    })
    expect(await sendBeforeLeaving(openApp(), ACCOUNT_ID)).toEqual({ count: 0, isKnown: false, refusals: [] })
    opening.mockRestore()

    expect((await left()).pending).toHaveLength(1)
  })
})
