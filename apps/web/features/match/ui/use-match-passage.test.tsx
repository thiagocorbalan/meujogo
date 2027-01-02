import { useSyncExternalStore, type ReactNode } from "react"
import { QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, renderHook, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { GroupRole, Match, Session, SessionMatch } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { received } from "../../../lib/device-clock"
import { createQueryClient } from "../../../lib/query-client"
import { groupsAs, SESSION as ACCOUNT } from "../../group-shell/testing"
import { FakeEventSource } from "../../live/test-support"
import { refusal, stubApi } from "../../players/test-support"
import { changeAccess } from "../../sessions/test-support"
import { changeElsewhere, ENDED, matchWith, nextWith, openMatch, PLACE, ROUTES, SESSION, type OpenedMatch } from "./testing"
import { matchQuery } from "./match-queries"
import { useMatchPassage } from "./use-match-passage"
import { useOpenMatch } from "./use-open-match"

const auth = vi.hoisted(() => ({ getSession: vi.fn() }))
/** The address, which the test moves as the router would. */
const address = vi.hoisted(() => {
  const listeners = new Set<() => void>()
  return {
    matchId: "",
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    open(matchId: string) {
      address.matchId = matchId
      listeners.forEach((listener) => listener())
    },
  }
})
const navigation = { push: vi.fn(), replace: vi.fn(), back: vi.fn() }
vi.mock("next/navigation", () => ({
  useParams: () => ({ ...PLACE, matchId: useSyncExternalStore(address.subscribe, () => address.matchId) }),
  useRouter: () => navigation,
  useSearchParams: () => new URLSearchParams(),
  useSelectedLayoutSegments: () => ["sessions", PLACE.sessionId, "matches", PLACE.matchId],
}))
vi.mock("../../../lib/auth-client", () => ({ authClient: auth }))

beforeEach(() => {
  auth.getSession.mockResolvedValue({ data: ACCOUNT, error: null })
  address.matchId = PLACE.matchId
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

const idOfMatch = (number: number) => `77777777-7777-4777-8777-${String(number).padStart(12, "0")}`
const pathOf = (number: number) => `/g/${PLACE.slug}/sessions/${PLACE.sessionId}/matches/${idOfMatch(number)}`
const RESULT = `/g/${PLACE.slug}/sessions/${PLACE.sessionId}`
const listed = (number: number, status: SessionMatch["status"]): SessionMatch => ({ ...SESSION.matches[0]!, id: idOfMatch(number), number, status })
const sessionWith = (...matches: SessionMatch[]): Session => ({ ...SESSION, matches })
const between = sessionWith(listed(4, "finished"))
const fifthStarted = sessionWith(listed(4, "finished"), listed(5, "in_progress"))
const live = matchWith([])
const ended = matchWith([], ENDED)

describe("the passage to the match that started", () => {
  type Seen = { match?: Match; session?: Session | undefined; isAnswered?: boolean; isOperator?: boolean; isHeld?: boolean }
  const follow = (first: Seen = {}) => {
    const told = vi.spyOn(toast, "info")
    const propsOf = ({ match = live, session = SESSION, ...seen }: Seen) => ({
      place: PLACE,
      match: received(match),
      isAnswered: true,
      session,
      isOperator: false,
      isHeld: false,
      ...seen,
    })
    const { rerender } = renderHook(useMatchPassage, { initialProps: propsOf(first) })
    return { told, see: (seen: Seen) => rerender(propsOf(seen)) }
  }
  const leads = () => navigation.replace.mock.calls

  test("is for who saw the other one end, once, and is told", () => {
    const { told, see } = follow()
    see({ match: ended, session: between })
    expect(leads()).toEqual([])
    see({ match: ended, session: fifthStarted })
    see({ match: ended, session: { ...fifthStarted } })

    expect(leads()).toEqual([[pathOf(5)]])
    expect(told.mock.calls).toEqual([["Começou a partida 5."]])
  })

  test.each([
    ["the session", { session: fifthStarted }],
    ["the match", { match: ended }],
  ])("is also for who reads the end and the start together, with %s first", (_, first) => {
    const { see } = follow()
    see(first)
    see({ match: ended, session: fifthStarted })

    expect(leads()).toEqual([[pathOf(5)]])
  })

  test("goes to the one that is played, and not to one that came and went meanwhile", () => {
    const { see } = follow()
    see({ match: ended, session: sessionWith(listed(4, "finished"), listed(5, "finished")) })
    expect(leads()).toEqual([])
    see({ match: ended, session: sessionWith(listed(4, "finished"), listed(5, "finished"), listed(6, "in_progress")) })

    expect(leads()).toEqual([[pathOf(6)]])
  })

  test("waits for the reopened match to end again", () => {
    const { see } = follow()
    see({ match: ended, session: between })
    see({ match: live, session: SESSION })
    see({ match: ended, session: fifthStarted })

    expect(leads()).toEqual([[pathOf(5)]])
  })

  test("is not for who opened it already over", () => {
    const { see } = follow({ match: ended, session: between })
    see({ match: ended, session: fifthStarted })

    expect(leads()).toEqual([])
  })

  test("is not for who only saw a copy from before being played", () => {
    const { see } = follow({ isAnswered: false })
    see({ match: ended, session: fifthStarted })

    expect(leads()).toEqual([])
  })

  test.each(["closed", "canceled"] as const)("does not happen in a session that is %s", (status) => {
    const { see } = follow()
    see({ match: ended, session: { ...fifthStarted, status } })

    expect(leads()).toEqual([])
  })

  test("is not for who operates, until they only watch", () => {
    const { see } = follow({ isOperator: true })
    see({ match: ended, session: fifthStarted, isOperator: true })
    expect(leads()).toEqual([])
    see({ match: ended, session: fifthStarted })

    expect(leads()).toEqual([[pathOf(5)]])
  })

  test("waits for what is open to be closed", () => {
    const { see } = follow()
    see({ match: ended, session: fifthStarted, isHeld: true })
    expect(leads()).toEqual([])
    see({ match: ended, session: fifthStarted })

    expect(leads()).toEqual([[pathOf(5)]])
  })
})

const idle = (api: OpenedMatch) => waitFor(() => expect(api.queryClient.isFetching()).toBe(0), { timeout: 3000 })
const lost = () => Promise.reject(new TypeError("Failed to fetch"))

async function watch(role: GroupRole = "player") {
  const api = await openMatch(live, { role })
  await idle(api)
  return api
}

/** The 4th ends and the 5th starts, in the API and for the router. */
function startFifth({ has, handlers }: OpenedMatch) {
  navigation.replace.mockImplementation((path: string) => act(() => address.open(path.split("/").at(-1)!)))
  handlers[ROUTES.match.replace(PLACE.matchId, idOfMatch(5))] = () => Response.json(matchWith([], { id: idOfMatch(5), number: 5 }))
  has.match = matchWith([], ENDED)
  has.session = fifthStarted
}

test("the screen of the next match keeps the announcement of its start", async () => {
  const api = await watch()
  api.has.session = between
  await changeElsewhere(api, matchWith([], ENDED))
  await screen.findByText("Próxima: Vermelho × Preto")
  startFifth(api)
  await changeElsewhere(api, api.has.match)

  expect(await screen.findByRole("heading", { name: "Partida 5 de 6" })).toBeDefined()
  expect(screen.getByText("Começou a partida 5.").closest("[aria-live=polite]")).not.toBeNull()
  expect(navigation.replace.mock.calls).toEqual([[pathOf(5)]])
  expect(screen.queryByText(/^Próxima/)).toBeNull()
})

test("without a connection nothing moves, and the screen catches up when it is back", async () => {
  const api = await watch()
  await waitFor(() => expect(FakeEventSource.open).toHaveLength(1))
  act(() => FakeEventSource.last.send("ready"))
  const online = { ...api.handlers }
  for (const route of [ROUTES.match, ROUTES.session, ROUTES.next]) api.handlers[route] = lost
  auth.getSession.mockImplementation(lost)
  act(() => FakeEventSource.last.fail())
  act(() => void window.dispatchEvent(new Event("online")))
  await screen.findByText(/^Sem conexão/)
  startFifth(api)
  await changeElsewhere(api, api.has.match)
  await idle(api)
  expect(screen.getByText("Ao vivo")).toBeDefined()
  expect(navigation.replace).not.toHaveBeenCalled()

  Object.assign(api.handlers, online)
  auth.getSession.mockResolvedValue({ data: ACCOUNT, error: null })
  act(() => void window.dispatchEvent(new Event("online")))
  await waitFor(() => expect(FakeEventSource.open).toHaveLength(1))
  act(() => FakeEventSource.last.send("ready"))

  expect(await screen.findByRole("heading", { name: "Partida 5 de 6" })).toBeDefined()
})

test("a kept copy counts as the match being played here only once the API gives it again", async () => {
  const client = createQueryClient()
  client.setQueryData(matchQuery(PLACE).queryKey, received(live))
  const api = stubApi({ [ROUTES.match]: () => refusal(403, "forbidden", "Você não pode fazer isso."), [ROUTES.session]: () => Response.json(SESSION) })
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  const { result } = renderHook(() => useOpenMatch(PLACE, ACCOUNT.user.id, false), { wrapper })
  await waitFor(() => expect(result.current.hasFailed).toBe(true))
  expect(result.current.view).toBeDefined()
  expect(result.current.isAnswered).toBe(false)
  api.handlers[ROUTES.match] = () => Response.json(matchWith([]))
  act(() => result.current.reload())

  await waitFor(() => expect(result.current.isAnswered).toBe(true))
})

test("a session that closes leads to the result, even with another match in its list", async () => {
  const api = await watch()
  api.has.session = { ...fifthStarted, status: "closed" }
  await changeElsewhere(api, matchWith([], ENDED))

  await waitFor(() => expect(navigation.replace.mock.calls).toEqual([[RESULT]]))
  expect(screen.queryByText(/^Começou/)).toBeNull()
})

test("who stops operating in the middle follows the matches as who only watches", async () => {
  const api = await watch("admin")
  await changeAccess(api.queryClient, (access) => ({ ...access, groups: groupsAs("player") }))
  api.has.session = between
  api.has.next = nextWith()
  await changeElsewhere(api, matchWith([], ENDED))

  expect(await screen.findByText("Próxima: Vermelho × Preto")).toBeDefined()
  expect(navigation.replace).not.toHaveBeenCalled()
  startFifth(api)
  await changeElsewhere(api, api.has.match)
  await waitFor(() => expect(navigation.replace.mock.calls).toEqual([[pathOf(5)]]))
})
