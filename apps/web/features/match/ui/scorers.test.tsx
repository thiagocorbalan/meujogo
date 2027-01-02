import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import type { Match } from "@meujogo/shared"
import { SESSION as ACCOUNT } from "../../group-shell/testing"
import { startAt, useSearchParams } from "../../navigation/address-testing"
import { ENDED, goalOf, matchWith, openMatch, PLACE, PLAYERS, type Player } from "./testing"

const auth = vi.hoisted(() => ({ getSession: vi.fn() }))
const navigation = { ...PLACE, push: vi.fn(), replace: vi.fn(), back: vi.fn() }
vi.mock("next/navigation", () => ({
  useParams: () => navigation,
  useRouter: () => navigation,
  useSearchParams: () => useSearchParams(),
  useSelectedLayoutSegments: () => ["sessions", PLACE.sessionId, "matches", PLACE.matchId],
}))
vi.mock("../../../lib/auth-client", () => ({ authClient: auth }))

beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2031, 0), toFake: ["Date", "performance"] })
  auth.getSession.mockResolvedValue({ data: ACCOUNT, error: null })
  startAt("/")
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** One goal of each, and more people than fit under the score. */
function crowdedMatch(fields: Partial<Match> = {}): Match {
  const scorers = [1, 2, 3, 4, 5].map((number): Player => ({
    ...PLAYERS.ANA,
    id: `55555555-5555-4555-8555-${String(number).padStart(12, "0")}`,
    name: `Autor ${String(number)}`,
    nickname: null,
  }))
  const match = matchWith(scorers.map((player, index) => goalOf(index + 1, player, { minuteS: index * 60 })), fields)
  return { ...match, people: [...match.people, ...scorers] }
}

test.each([
  ["who operates it", "admin", {}],
  ["who watches it", "player", {}],
  ["who opens it after the end", "admin", ENDED],
] as const)("the ones that do not fit under the score are in the timeline, for %s", async (_, role, fields) => {
  await openMatch(crowdedMatch(fields), { role })
  expect(screen.getByText("Autor 1 1'")).toBeDefined()
  fireEvent.click(screen.getByRole("button", { name: "Mais 2 autores de gols do Time Amarelo, ver na linha do tempo" }))

  const tab = screen.getByRole("tab", { name: "Linha do tempo" })
  await waitFor(() => expect(tab.getAttribute("aria-selected")).toBe("true"))
  expect(await screen.findByText("Gol de Autor 5")).toBeDefined()
  expect(document.activeElement).toBe(tab)
})
