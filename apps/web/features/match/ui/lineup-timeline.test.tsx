import { cleanup, fireEvent, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import type { CorrectEventRequest, Match, MatchEvent } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { SESSION as ACCOUNT } from "../../group-shell/testing"
import { identityOf } from "../../sessions/test-support"
import { button, goalOf, idOf, matchWith, openMatch, PLACE, PLAYERS, ROUTES } from "./testing"

const { KEEPER, ANA, CAIO } = PLAYERS
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))
const navigation = { ...PLACE, push: vi.fn(), replace: vi.fn(), back: vi.fn() }
const search = vi.hoisted(() => ({ tab: "timeline" }))
vi.mock("next/navigation", () => ({
  useParams: () => navigation,
  useRouter: () => navigation,
  useSearchParams: () => new URLSearchParams(`tab=${search.tab}`),
  useSelectedLayoutSegments: () => ["sessions", PLACE.sessionId, "matches", PLACE.matchId],
}))
vi.mock("../../../lib/auth-client", () => ({ authClient: auth }))

beforeEach(() => {
  search.tab = "timeline"
  vi.useFakeTimers({ now: Date.UTC(2031, 0), toFake: ["Date", "performance"] })
  auth.getSession.mockResolvedValue({ data: ACCOUNT, error: null })
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

const settle = () => vi.advanceTimersByTime(500)
const bento = identityOf("Bento")
const { a, b } = matchWith([]).teams
const recorded = { minuteS: 60, teamId: a.id, recordedByMe: true }
const CHANGE: MatchEvent = {
  ...recorded,
  id: idOf(2),
  type: "substitution",
  playerId: ANA.id,
  relatedPlayerId: bento.id,
  reason: "fatigue",
  isTemporary: true,
}
const stay = { teamId: a.id, role: "outfield", enteredAtS: 0, leftAtS: null } as const

/** Ana scored and left to Bento in the 1st minute. */
function changedMatch(events: MatchEvent[], fields: Partial<Match> = {}): Match {
  const match = matchWith(events, fields)
  return {
    ...match,
    teams: { a: { ...a, players: [KEEPER, { ...bento, role: "outfield" }] }, b },
    people: [...match.people, bento],
    participations: [
      { ...stay, playerId: KEEPER.id, role: "goalkeeper" },
      { ...stay, playerId: ANA.id, leftAtS: 60 },
      { ...stay, playerId: bento.id, enteredAtS: 60 },
      { ...stay, playerId: CAIO.id, teamId: b.id },
    ],
  }
}

test("who came in or out shows in the timeline, and only the goal can be corrected", async () => {
  await openMatch(changedMatch([goalOf(1, ANA), CHANGE]))
  const list = await screen.findByRole("group", { name: "Lances da partida" })

  expect(within(list).getByText("Sai Ana, entra Bento · cansaço")).toBeDefined()
  expect(within(list).getAllByRole("button", { name: /^Corrigir lance/ })).toHaveLength(1)
})

test("a goal from before the change is corrected with who was on the field then", async () => {
  const goal = goalOf(1, CAIO)
  const api = await openMatch(changedMatch([goal, CHANGE]))
  api.handlers[ROUTES.correct(goal.id)] = () => Response.json(changedMatch([CHANGE]))
  fireEvent.click(await screen.findByRole("button", { name: "Corrigir lance: Gol de Caio" }))
  settle()
  fireEvent.click(button(/^Autor/))
  settle()
  expect(screen.queryByRole("button", { name: /Bento/ })).toBeNull()
  fireEvent.click(button(/Ana/))
  settle()
  fireEvent.click(button("Salvar"))

  await screen.findByText("Lance corrigido. Placar recalculado.")
  expect(api.writes()[0]?.body as CorrectEventRequest).toMatchObject({ type: "goal", playerId: ANA.id })
})

test("the last change is undone, and who left is back on the field", async () => {
  search.tab = ""
  const api = await openMatch(changedMatch([CHANGE], { undoableEventId: CHANGE.id }))
  api.handlers[ROUTES.undo] = () => new Promise<Response>(() => {})
  await screen.findByRole("button", { name: /Marcar gol de Bento/ })
  fireEvent.click(button(/^Desfazer/))
  settle()
  const question = screen.getByRole("alertdialog", { name: "Desfazer a troca de Ana?" })
  fireEvent.click(within(question).getByRole("button", { name: "Desfazer" }))

  await screen.findByText("Troca de Ana desfeita.")
  expect(await screen.findByRole("button", { name: /Marcar gol de Ana/ })).toBeDefined()
  expect(screen.queryByRole("button", { name: /Marcar gol de Bento/ })).toBeNull()
})
