import { cleanup, fireEvent, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { SESSION as ACCOUNT } from "../../group-shell/testing"
import { choose, openLineup, OUTSIDE, settle, tap } from "./lineup-testing"
import { button, goalOf, matchWith, openMatch, PLACE, PLAYERS, ROUTES, scoreIs } from "./testing"

const { ANA, CAIO } = PLAYERS
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))
const navigation = { ...PLACE, push: vi.fn(), replace: vi.fn(), back: vi.fn() }
vi.mock("next/navigation", () => ({
  useParams: () => navigation,
  useRouter: () => navigation,
  useSearchParams: () => new URLSearchParams(),
  useSelectedLayoutSegments: () => ["sessions", PLACE.sessionId, "matches", PLACE.matchId],
}))
vi.mock("../../../lib/auth-client", () => ({ authClient: auth }))

beforeEach(() => {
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

const scoreOf = (name: string) => screen.getByRole("button", { name: `Marcar gol de ${name}`, hidden: true })
const byFinger = { detail: 1 }

test("the second tap on Substituir scores no goal, and one a little later does", async () => {
  await openLineup()
  await choose("Substituir jogador")
  tap(/Ana$/)
  tap(/Gil$/)
  fireEvent.click(button("Substituir"), byFinger)
  vi.advanceTimersByTime(400)
  fireEvent.click(scoreOf(CAIO.name), byFinger)
  await screen.findByText(`${OUTSIDE.GIL.name} entrou no lugar de Ana.`)
  expect(screen.queryByText(/^Gol de Caio registrado/)).toBeNull()

  vi.advanceTimersByTime(100)
  fireEvent.click(scoreOf(CAIO.name), byFinger)
  await screen.findByText(/^Gol de Caio registrado/)
})

test("the second tap on the question about undoing scores no goal", async () => {
  const goal = goalOf(1, ANA)
  const api = await openMatch(matchWith([goal], { undoableEventId: goal.id }))
  api.handlers[ROUTES.undo] = () => new Promise<Response>(() => {})
  fireEvent.click(button(/^Desfazer/))
  settle()
  fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Desfazer" }), byFinger)
  vi.advanceTimersByTime(300)
  fireEvent.click(scoreOf(CAIO.name), byFinger)

  await screen.findByText("Gol de Ana desfeito.")
  scoreIs(0, 0)
})

test("the second tap on who scored against does not score for who was under the sheet", async () => {
  const api = await openMatch(matchWith([]))
  api.handlers[ROUTES.events] = () => new Promise<Response>(() => {})
  tap("Gol contra")
  const sheet = within(screen.getByRole("dialog", { name: "Quem fez contra?" }))
  fireEvent.click(sheet.getByRole("button", { name: /Ana$/ }), byFinger)
  vi.advanceTimersByTime(499)
  fireEvent.click(scoreOf(CAIO.name), byFinger)
  scoreIs(0, 1)

  vi.advanceTimersByTime(1)
  fireEvent.click(scoreOf(CAIO.name), byFinger)
  scoreIs(0, 2)
})
