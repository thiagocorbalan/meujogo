import { createRef, type ReactNode } from "react"
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query"
import { act, cleanup, render, renderHook, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import type { Match, NextMatch } from "@meujogo/shared"
import { received } from "../../../lib/device-clock"
import { ACCESS_QUERY_KEY, createQueryClient } from "../../../lib/query-client"
import { groupsAs, SESSION as ACCOUNT } from "../../group-shell/testing"
import { FakeEventSource } from "../../live/test-support"
import { useSessionLive } from "../../live/use-session-live"
import { SLUG, stubApi } from "../../players/test-support"
import { nextMatchQuery } from "../../sessions/next-match-queries"
import { NightPanel } from "../../sessions/night-panel"
import { nextMatchKey } from "../../sessions/session-queries"
import { later, matchOf, nextMatchOf, playedMatchOf, sessionOf, SESSIONS_PATH, sessionTeamsOf } from "../../sessions/test-support"
import { matchQuery, storeMatch } from "./match-queries"

const auth = vi.hoisted(() => ({ getSession: vi.fn() }))
vi.mock("../../../lib/auth-client", () => ({ authClient: auth }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }))

const teams = sessionTeamsOf([], [], [])
const session = { ...sessionOf({ status: "in_progress", teams, matches: [playedMatchOf()] }), changeover: null }
const PLACE = { slug: SLUG, sessionId: session.id, matchId: playedMatchOf().id }
const NEXT = `GET ${SESSIONS_PATH}/${session.id}/next-match`
const KEPT = "Próxima: Vermelho × Preto"
const CORRECTED = "Próxima: Amarelo × Preto"
const corrected = nextMatchOf({
  suggestion: { teamA: teams[0]!, teamB: teams[2]!, reason: "loser_leaves" },
  serverNow: "2026-11-10T23:13:00.000Z",
})
const ended = (fields: Partial<Match> = {}) =>
  received(matchOf({ id: PLACE.matchId, number: 1, status: "finished", endedAt: "2026-11-10T23:10:00.000Z", score: { a: 0, b: 1 }, ...fields }))

let queryClient: QueryClient
const inApp = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>

function openPanel() {
  render(<NightPanel slug={SLUG} role="player" session={session} accountId={ACCOUNT.user.id} isUnsavedRef={createRef<boolean>() as never} />, { wrapper: inApp })
}
const store = (match: ReturnType<typeof ended>) => act(() => storeMatch(queryClient, PLACE, match, ACCOUNT.user.id))

beforeEach(() => {
  auth.getSession.mockResolvedValue({ data: ACCOUNT, error: null })
  queryClient = createQueryClient()
  queryClient.setQueryData(ACCESS_QUERY_KEY, { status: "signed_in", account: ACCOUNT.user, groups: groupsAs("player") })
  queryClient.setQueryData(nextMatchQuery(SLUG, session.id).queryKey, received(nextMatchOf()))
  queryClient.setQueryData(matchQuery(PLACE).queryKey, ended())
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function serveLater() {
  const { response, answer } = later()
  const api = stubApi({ [NEXT]: () => response })
  return { ...api, answer: (next: NextMatch) => answer(Response.json(next)) }
}

/** The channel of the screen of the match, which closes with it. */
async function hear(update: Parameters<FakeEventSource["update"]>[0]) {
  const { unmount } = renderHook(() => useSessionLive(SLUG, session.id), { wrapper: inApp })
  await waitFor(() => expect(FakeEventSource.open).toHaveLength(1))
  act(() => FakeEventSource.last.update(update))
  unmount()
}

test.each([
  ["made here", () => store(ended({ score: { a: 1, b: 0 } }))],
  ["that got here live", () => hear({ changes: ["match"], matchId: PLACE.matchId })],
])("what came next before a correction %s is not shown while it is read again", async (_, correct) => {
  const { answer } = serveLater()
  await correct()
  openPanel()
  expect(screen.queryByText(KEPT)).toBeNull()
  answer(corrected)

  expect(await screen.findByText(CORRECTED)).toBeDefined()
})

test.each([
  ["was only to be read again", () => queryClient.invalidateQueries({ queryKey: nextMatchKey(SLUG, session.id) })],
  ["has a match whose result is the same", () => store(ended({ serverNow: "2026-11-10T23:12:00.000Z" }))],
  ["had another goalkeeper chosen elsewhere", () => hear({ changes: ["teams", "match"], matchId: PLACE.matchId })],
])("what comes next shows at once when the night %s", async (_, happen) => {
  serveLater()
  await happen()
  openPanel()

  expect(screen.getByText(KEPT)).toBeDefined()
})

const lost = () => Promise.reject(new TypeError("Failed to fetch"))

test("with no connection after a correction, what was kept shows before the second try", async () => {
  queryClient.setDefaultOptions({ queries: { retryDelay: 60_000 } })
  const api = serveLater()
  await store(ended({ score: { a: 1, b: 0 } }))
  api.handlers[NEXT] = lost
  openPanel()

  expect(await screen.findByText(KEPT)).toBeDefined()
  expect(queryClient.isFetching()).toBe(1)
})

test("what was kept after a correction that could not be read stays while it is tried again", async () => {
  queryClient.setDefaultOptions({ queries: { retryDelay: 0 } })
  const api = serveLater()
  await store(ended({ score: { a: 1, b: 0 } }))
  api.handlers[NEXT] = lost
  openPanel()
  await waitFor(() => expect(queryClient.isFetching()).toBe(0))
  const { response } = later()
  api.handlers[NEXT] = () => response
  act(() => void queryClient.invalidateQueries({ queryKey: nextMatchKey(SLUG, session.id) }))

  await waitFor(() => expect(queryClient.isFetching()).toBe(1))
  expect(screen.getByText(KEPT)).toBeDefined()
})

test("a correction after a read that failed hides what was kept again", async () => {
  const api = serveLater()
  api.handlers[NEXT] = lost
  await queryClient.fetchQuery({ ...nextMatchQuery(SLUG, session.id), retry: false }).catch(() => {})
  api.handlers[NEXT] = () => later().response
  await store(ended({ score: { a: 1, b: 0 } }))
  openPanel()

  expect(screen.queryByText(KEPT)).toBeNull()
})

test("a read that started before the correction does not bring back what came next then", async () => {
  const before = serveLater()
  void queryClient.prefetchQuery(nextMatchQuery(SLUG, session.id))
  await waitFor(() => expect(before.reads()).toHaveLength(1))
  before.handlers[NEXT] = () => later().response
  await store(ended({ score: { a: 1, b: 0 } }))
  before.answer(nextMatchOf({ serverNow: "2026-11-10T23:12:30.000Z" }))
  openPanel()
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)))

  expect(screen.queryByText(KEPT)).toBeNull()
})
