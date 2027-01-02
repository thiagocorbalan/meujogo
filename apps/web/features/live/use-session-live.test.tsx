import type { LiveUpdate } from "@meujogo/shared"
import { QueryClientProvider, useQuery, type QueryClient } from "@tanstack/react-query"
import { act, cleanup, render } from "@testing-library/react"
import { StrictMode, type ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { authClient } from "../../lib/auth-client"
import { ACCESS_QUERY_KEY, getQueryClient } from "../../lib/query-client"
import { forgetSignedOutAccount } from "../access/sign-out"
import { groupQuery } from "../group-shell/group-queries"
import { apiFailure, groupDetail, groupsAs, RACHA, SESSION } from "../group-shell/testing"
import { attendanceQuery } from "../sessions/attendance-queries"
import { matchQuery } from "../match/ui/match-queries"
import { sessionsKey } from "../sessions/session-keys"
import { currentSessionQuery, sessionQuery } from "../sessions/session-queries"
import { attendanceOf, currentOf, later, matchOf, sessionOf } from "../sessions/test-support"
import { FakeEventSource } from "./test-support"
import { useSessionLive } from "./use-session-live"

vi.mock("../../lib/auth-client", () => ({ authClient: { getSession: vi.fn() } }))

const SESSION_ID = sessionOf().id
const MATCH_ID = matchOf().id
const OTHER_MATCH_ID = "77777777-7777-4777-8777-000000000005"
const PATHS = {
  group: `/groups/${RACHA}`,
  current: `/groups/${RACHA}/sessions/current`,
  session: `/groups/${RACHA}/sessions/${SESSION_ID}`,
  attendance: `/groups/${RACHA}/sessions/${SESSION_ID}/attendance`,
  match: `/groups/${RACHA}/sessions/${SESSION_ID}/matches/${MATCH_ID}`,
  otherMatch: `/groups/${RACHA}/sessions/${SESSION_ID}/matches/${OTHER_MATCH_ID}`,
}
type Read = keyof typeof PATHS

const EVERYTHING: Read[] = ["attendance", "current", "match", "otherMatch", "session"]
const BURST_MS = 300

const getSession = vi.mocked(authClient.getSession) as unknown as ReturnType<typeof vi.fn>
const onReconnected = vi.fn()
const onRead = vi.fn()
let answers: Record<Read, () => Response | Promise<Response>>
let reads: Read[]
let queryClient: QueryClient

function Screen({ sessionId }: { sessionId: string }) {
  const status = useSessionLive(RACHA, sessionId, { onReconnected, onRead })
  useQuery(groupQuery(RACHA))
  useQuery(currentSessionQuery(RACHA))
  useQuery(sessionQuery(RACHA, SESSION_ID))
  useQuery(attendanceQuery(RACHA, SESSION_ID))
  useQuery(matchQuery({ slug: RACHA, sessionId: SESSION_ID, matchId: MATCH_ID }))
  useQuery(matchQuery({ slug: RACHA, sessionId: SESSION_ID, matchId: OTHER_MATCH_ID }))
  return <p>{status}</p>
}

const inApp = (content: ReactNode) => <QueryClientProvider client={queryClient}>{content}</QueryClientProvider>

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const channel = () => FakeEventSource.last
const statusOf = ({ container }: { container: HTMLElement }) => container.textContent

/** Without the reads of the opening. */
async function openScreen() {
  const view = render(inApp(<Screen sessionId={SESSION_ID} />))
  await pass(0)
  channel().send("ready")
  await pass(BURST_MS)
  reads = []
  return view
}

async function loseChannel() {
  act(() => channel().fail())
  await pass(2_000)
}

/** A write of the group on its way, until the test says that it was answered. */
function startWrite() {
  let finish = () => {}
  const answer = new Promise<void>((resolve) => {
    finish = resolve
  })
  const mutation = queryClient.getMutationCache().build(queryClient, {
    mutationKey: sessionsKey(RACHA),
    mutationFn: () => answer,
  })
  void mutation.execute(undefined)
  return finish
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(Math, "random").mockReturnValue(1)
  vi.stubGlobal("EventSource", FakeEventSource)
  vi.stubGlobal("fetch", async (url: string) => {
    const path = new URL(url).pathname
    const read = (Object.keys(PATHS) as Read[]).find((name) => PATHS[name] === path)
    if (!read) return apiFailure(404, "not_found", "Não encontramos.")
    reads.push(read)
    return answers[read]()
  })
  FakeEventSource.opened = []
  reads = []
  answers = {
    group: () => Response.json(groupDetail(RACHA, "Temporada 2026")),
    current: () => Response.json(currentOf({ session: sessionOf({ id: SESSION_ID }) })),
    session: () => Response.json(sessionOf({ id: SESSION_ID })),
    attendance: () => Response.json(attendanceOf()),
    match: () => Response.json(matchOf()),
    otherMatch: () => Response.json(matchOf({ id: OTHER_MATCH_ID, number: 5 })),
  }
  getSession.mockResolvedValue({ data: SESSION, error: null })
  queryClient = getQueryClient()
  queryClient.setQueryData(ACCESS_QUERY_KEY, {
    status: "signed_in",
    account: { id: SESSION.user.id, name: SESSION.user.name, email: SESSION.user.email, image: null },
    groups: groupsAs("player"),
  })
})

afterEach(() => {
  cleanup()
  queryClient.clear()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.resetAllMocks()
})

describe("the channel", () => {
  test("is of the session, and goes with the login", async () => {
    await openScreen()
    expect(channel().url).toBe(`http://localhost:5000/groups/${RACHA}/sessions/${SESSION_ID}/events`)
    expect(channel().options).toEqual({ withCredentials: true })
  })

  test("closes with the screen, and nothing runs after it", async () => {
    const view = await openScreen()
    channel().update({ changes: ["session"] })
    view.unmount()
    expect(FakeEventSource.open).toHaveLength(0)

    document.dispatchEvent(new Event("visibilitychange"))
    await pass(120_000)
    expect(FakeEventSource.opened).toHaveLength(1)
    expect(reads).toEqual([])
  })

  test("closes when the session is another one, whose status starts anew", async () => {
    const view = await openScreen()
    act(() => channel().fail())
    expect(statusOf(view)).toBe("reconnecting")

    view.rerender(inApp(<Screen sessionId="another" />))
    await pass(0)
    expect(statusOf(view)).toBe("connected")
    expect(FakeEventSource.open.map(({ url }) => url)).toEqual([expect.stringContaining("/sessions/another/events")])
  })

  test("is the same one when the screen is drawn again", async () => {
    const view = await openScreen()
    view.rerender(inApp(<Screen sessionId={SESSION_ID} />))
    expect(FakeEventSource.opened).toHaveLength(1)
  })

  test("is only one under StrictMode", async () => {
    render(<StrictMode>{inApp(<Screen sessionId={SESSION_ID} />)}</StrictMode>)
    await pass(0)
    expect(FakeEventSource.open).toHaveLength(1)
  })
})

describe("an update", () => {
  test.each<[string, LiveUpdate, Read[]]>([
    ["session", { changes: ["session"] }, ["attendance", "current", "session"]],
    ["attendance", { changes: ["attendance"] }, ["attendance", "session"]],
    ["teams", { changes: ["teams"] }, ["attendance", "session"]],
    ["one match", { changes: ["match"], matchId: MATCH_ID }, ["match", "session"]],
    ["any match", { changes: ["match"] }, ["match", "otherMatch", "session"]],
  ])("of %s reads again only what it changed", async (_, update, expected) => {
    await openScreen()
    channel().update(update)
    await pass(BURST_MS)
    expect(reads.toSorted()).toEqual(expected)
  })

  test("in a burst reads each thing once every 300 ms", async () => {
    await openScreen()
    for (let time = 0; time < 6; time++) {
      channel().update({ changes: ["attendance"] })
      await pass(50)
    }
    expect(reads.toSorted()).toEqual(["attendance", "session"])

    channel().update({ changes: ["attendance"] })
    await pass(BURST_MS)
    expect(reads.toSorted()).toEqual(["attendance", "attendance", "session", "session"])
  })

  test("waits for a write of the group, whose answer the read could be older than", async () => {
    await openScreen()
    const finish = startWrite()
    channel().update({ changes: ["attendance"] })
    await pass(BURST_MS * 5)
    expect(reads).toEqual([])

    finish()
    await pass(BURST_MS)
    expect(reads.toSorted()).toEqual(["attendance", "session"])
  })

  test("during the first read, which can be from before the change, reads once more after it", async () => {
    const slow = later()
    answers.attendance = () => slow.response
    render(inApp(<Screen sessionId={SESSION_ID} />))
    await pass(0)
    channel().update({ changes: ["attendance"] })
    await pass(BURST_MS)
    expect(reads.filter((read) => read === "attendance")).toHaveLength(1)

    answers.attendance = () => Response.json(attendanceOf())
    slow.answer(Response.json(attendanceOf()))
    await pass(BURST_MS)
    expect(reads.filter((read) => read === "attendance")).toHaveLength(2)
  })

  test("tells once that it was read, only after the answers are here", async () => {
    await openScreen()
    onRead.mockClear()
    const slow = later()
    answers.session = () => slow.response
    channel().update({ changes: ["attendance"] })
    await pass(BURST_MS)
    expect(onRead).not.toHaveBeenCalled()

    slow.answer(Response.json(sessionOf({ id: SESSION_ID })))
    await pass(0)
    expect(onRead).toHaveBeenCalledTimes(1)
  })

  test("whose answers come after the screen is gone tells nothing", async () => {
    const view = await openScreen()
    onRead.mockClear()
    const slow = later()
    answers.session = () => slow.response
    channel().update({ changes: ["attendance"] })
    await pass(BURST_MS)
    view.unmount()
    slow.answer(Response.json(sessionOf({ id: SESSION_ID })))
    await pass(0)
    expect(onRead).not.toHaveBeenCalled()
  })

  test("that the screen leaves before reading is read by the next one", async () => {
    const view = await openScreen()
    channel().update({ changes: ["session"] })
    view.unmount()
    expect(queryClient.getQueryState(currentSessionQuery(RACHA).queryKey)?.isInvalidated).toBe(true)
    expect(reads).toEqual([])
  })
})

describe("the connection", () => {
  test("reads everything of the session at the first opening, without telling that it came back", async () => {
    render(inApp(<Screen sessionId={SESSION_ID} />))
    await pass(0)
    reads = []
    channel().send("ready")
    await pass(BURST_MS)
    expect(reads.toSorted()).toEqual(EVERYTHING)
    expect(onReconnected).not.toHaveBeenCalled()
  })

  test("reads everything again and tells when it comes back", async () => {
    const view = await openScreen()
    await loseChannel()
    expect(statusOf(view)).toBe("reconnecting")
    expect(FakeEventSource.opened).toHaveLength(2)
    reads = []

    act(() => channel().send("ready"))
    await pass(BURST_MS)
    expect(statusOf(view)).toBe("connected")
    expect(reads.toSorted()).toEqual(EVERYTHING)
    expect(onReconnected).toHaveBeenCalledTimes(1)
  })

  test("stays with the tab hidden, and comes back at once with it when it died", async () => {
    await openScreen()
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden")
    document.dispatchEvent(new Event("visibilitychange"))
    expect(FakeEventSource.open).toHaveLength(1)

    act(() => channel().fail())
    document.dispatchEvent(new Event("visibilitychange"))
    await pass(0)
    expect(FakeEventSource.opened).toHaveLength(1)

    visibility.mockReturnValue("visible")
    document.dispatchEvent(new Event("visibilitychange"))
    await pass(0)
    expect(FakeEventSource.opened).toHaveLength(2)
  })
})

describe("the network that comes back", () => {
  const comeBack = () => act(() => window.dispatchEvent(new Event("online")))
  const look = () => act(() => document.dispatchEvent(new Event("visibilitychange")))

  /** Long enough for the next try to be far away. */
  async function loseNetwork() {
    getSession.mockRejectedValue(new TypeError("Failed to fetch"))
    act(() => channel().fail())
    await pass(75_000)
    expect(FakeEventSource.opened).toHaveLength(1)
    getSession.mockResolvedValue({ data: SESSION, error: null })
  }

  test("reopens the channel at once, also with the tab hidden", async () => {
    const view = await openScreen()
    await loseNetwork()
    expect(statusOf(view)).toBe("offline")
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden")
    comeBack()
    await pass(0)
    expect(FakeEventSource.open).toHaveLength(1)
    act(() => channel().send("ready"))
    expect(statusOf(view)).toBe("connected")
  })

  test.each([
    ["the network and then the screen", [comeBack, look]],
    ["the screen and then the network", [look, comeBack]],
  ])("with %s, opens only one", async (_, events) => {
    await openScreen()
    await loseNetwork()
    getSession.mockClear()
    for (const happen of events) happen()
    await pass(0)
    for (const happen of events) happen()
    await pass(0)
    expect(FakeEventSource.opened).toHaveLength(2)
    expect(getSession).toHaveBeenCalledTimes(1)
  })

  test("leaves a channel that is alive as it is", async () => {
    await openScreen()
    getSession.mockClear()
    comeBack()
    await pass(0)
    expect(FakeEventSource.opened).toHaveLength(1)
    expect(FakeEventSource.open).toHaveLength(1)
    expect(getSession).not.toHaveBeenCalled()
  })

  test("a channel that died without telling is noticed 70 s after its last sign", async () => {
    await openScreen()
    channel().send("ping")
    await pass(40_000)
    comeBack()
    await pass(29_999)
    expect(FakeEventSource.opened).toHaveLength(1)
    await pass(1 + 2_000)
    expect(FakeEventSource.opened).toHaveLength(2)
    expect(FakeEventSource.open).toHaveLength(1)
  })

  test("reads soon after the channel is back what waited for the login, in one burst", async () => {
    await openScreen()
    getSession.mockRejectedValue(new TypeError("Failed to fetch"))
    channel().update({ changes: ["attendance"] })
    act(() => channel().fail())
    await pass(75_000)
    expect(reads).toEqual([])
    getSession.mockResolvedValue({ data: SESSION, error: null })
    comeBack()
    await pass(0)
    getSession.mockClear()
    reads = []

    act(() => channel().send("ready"))
    await pass(BURST_MS)
    expect(reads.toSorted()).toEqual(EVERYTHING)
    await pass(35_000)
    expect(reads.toSorted()).toEqual(EVERYTHING)
    expect(getSession).toHaveBeenCalledTimes(1)
  })

  test("does not read twice when the channel is back while the login is read", async () => {
    await openScreen()
    let answerLogin: (login: unknown) => void = () => {}
    getSession.mockReturnValueOnce(new Promise((resolve) => (answerLogin = resolve)))
    channel().update({ changes: ["attendance"] })
    await pass(BURST_MS)
    getSession.mockClear()
    act(() => channel().send("ready"))
    await pass(BURST_MS * 3)
    expect(getSession).not.toHaveBeenCalled()
    expect(reads).toEqual([])

    answerLogin({ data: SESSION, error: null })
    await pass(BURST_MS * 3)
    expect(reads.toSorted()).toEqual(EVERYTHING)
  })

  test.each<[string, () => void, number]>([
    ["was lost before the channel got ready, does not wait", () => getSession.mockRejectedValue(new TypeError("Failed to fetch")), 2],
    ["was lost while the session was read, does not wait", () => (answers.session = () => Promise.reject(new TypeError("Failed to fetch"))), 2],
    ["is there and the API has too many requests, waits", () => getSession.mockResolvedValue({ data: null, error: { status: 429 } }), 1],
    ["is there and the API fails, waits", () => getSession.mockResolvedValue({ data: null, error: { status: 503 } }), 1],
  ])("when it %s", async (_, breakAccess, opened) => {
    const working = answers.session
    render(inApp(<Screen sessionId={SESSION_ID} />))
    await pass(0)
    breakAccess()
    act(() => channel().fail())
    // Until the next try is far away.
    await pass(18_000)
    expect(FakeEventSource.opened).toHaveLength(1)
    getSession.mockResolvedValue({ data: SESSION, error: null })
    answers.session = working
    comeBack()
    await pass(0)
    expect(FakeEventSource.opened).toHaveLength(opened)
  })

  test("does nothing once the screen is closed", async () => {
    const view = await openScreen()
    act(() => channel().fail())
    const removed = vi.spyOn(window, "removeEventListener")
    view.unmount()
    comeBack()
    await pass(60_000)
    expect(FakeEventSource.opened).toHaveLength(1)
    expect(removed).toHaveBeenCalledWith("online", expect.any(Function))
  })
})

const isAccessOld = () => queryClient.getQueryState(ACCESS_QUERY_KEY)?.isInvalidated

/** What the browser is by now, after what was done on another tab. */
const OTHER_LOGINS: [string, unknown][] = [
  ["another account", { ...SESSION, user: { ...SESSION.user, id: "u2", email: "marta@email.com" } }],
  ["nobody", null],
]

describe("with the login of another tab", () => {
  test.each(OTHER_LOGINS)("of %s, no channel is opened", async (_, login) => {
    getSession.mockResolvedValue({ data: login, error: null })
    render(inApp(<Screen sessionId={SESSION_ID} />))
    await pass(0)
    expect(isAccessOld()).toBe(true)
    await pass(600_000)
    expect(FakeEventSource.opened).toHaveLength(0)
  })

  test.each(OTHER_LOGINS)("of %s, an update reads nothing and closes the channel", async (_, login) => {
    const view = await openScreen()
    getSession.mockResolvedValue({ data: login, error: null })
    channel().update({ changes: ["session", "match"] })
    await pass(BURST_MS)
    expect(isAccessOld()).toBe(true)
    await pass(600_000)
    expect(reads).toEqual([])
    expect(FakeEventSource.open).toHaveLength(0)
    expect(FakeEventSource.opened).toHaveLength(1)
    expect(statusOf(view)).toBe("closed")
  })

  test("the login is read once for each burst", async () => {
    await openScreen()
    getSession.mockClear()
    for (let time = 0; time < 5; time++) {
      channel().update({ changes: ["session", "match"] })
      await pass(50)
    }
    await pass(50)
    expect(reads).toHaveLength(5)
    expect(getSession).toHaveBeenCalledTimes(1)
  })

  test("while the login cannot be read, an update waits for it, with the channel open", async () => {
    await openScreen()
    getSession.mockRejectedValue(new TypeError("Failed to fetch"))
    channel().update({ changes: ["attendance"] })
    await pass(BURST_MS)
    expect(reads).toEqual([])

    getSession.mockResolvedValue({ data: SESSION, error: null })
    await pass(4_000)
    expect(reads.toSorted()).toEqual(["attendance", "session"])
    expect(FakeEventSource.open).toHaveLength(1)
  })

  test("an update that comes while the login is read is not lost", async () => {
    await openScreen()
    let answerLogin: (login: unknown) => void = () => {}
    getSession.mockReturnValueOnce(new Promise((resolve) => (answerLogin = resolve)))
    channel().update({ changes: ["attendance"] })
    await pass(BURST_MS)
    channel().update({ changes: ["match"], matchId: MATCH_ID })
    await pass(BURST_MS)
    expect(reads).toEqual([])

    answerLogin({ data: SESSION, error: null })
    await pass(BURST_MS)
    expect(reads.toSorted()).toEqual(["attendance", "match", "session"])
  })
})

describe("a channel that is refused", () => {
  async function expectNoMoreTries() {
    await pass(600_000)
    expect(FakeEventSource.opened).toHaveLength(1)
  }

  test("is not tried again once the login is over, and the access is read again", async () => {
    await openScreen()
    getSession.mockResolvedValue({ data: null, error: null })
    await loseChannel()
    expect(isAccessOld()).toBe(true)
    await expectNoMoreTries()
  })

  test("is not tried again when the API answers 401", async () => {
    await openScreen()
    answers.session = () => apiFailure(401, "unauthenticated", "Entre.")
    await loseChannel()
    expect(isAccessOld()).toBe(true)
    await expectNoMoreTries()
  })

  test("is not tried again with the login of another account", async () => {
    await openScreen()
    getSession.mockResolvedValue({ data: { ...SESSION, user: { ...SESSION.user, id: "u2", email: "marta@email.com" } }, error: null })
    await loseChannel()
    expect(isAccessOld()).toBe(true)
    expect(reads).toEqual([])
    await expectNoMoreTries()
  })

  test("is not tried again once the group is gone, which the app already shows", async () => {
    await openScreen()
    answers.session = answers.group = () => apiFailure(404, "not_found", "Não encontramos.")
    await loseChannel()
    expect(queryClient.getQueryData(groupQuery(RACHA).queryKey)).toBeNull()
    await expectNoMoreTries()
  })

  test("is not tried again after signing out with the screen open", async () => {
    await openScreen()
    act(() => channel().fail())
    act(() => forgetSignedOutAccount(queryClient))
    getSession.mockClear()
    await expectNoMoreTries()
    expect(getSession).not.toHaveBeenCalled()
  })

  test("is not tried again after signing out while the login is read", async () => {
    await openScreen()
    let answerLogin: (login: unknown) => void = () => {}
    getSession.mockReturnValue(new Promise((resolve) => (answerLogin = resolve)))
    await loseChannel()
    act(() => forgetSignedOutAccount(queryClient))
    answerLogin({ data: SESSION, error: null })
    await expectNoMoreTries()
  })

  test.each<[string, () => void]>([
    ["the login cannot be read", () => getSession.mockRejectedValue(new TypeError("Failed to fetch"))],
    ["the session cannot be read", () => (answers.session = () => apiFailure(503, "unavailable", "Tenta de novo."))],
  ])("is tried again later while %s", async (_, breakApi) => {
    await openScreen()
    const working = answers.session
    breakApi()
    await loseChannel()
    await pass(1_000)
    expect(FakeEventSource.opened).toHaveLength(1)

    answers.session = working
    getSession.mockResolvedValue({ data: SESSION, error: null })
    await pass(4_000)
    expect(FakeEventSource.opened).toHaveLength(2)
  })
})
