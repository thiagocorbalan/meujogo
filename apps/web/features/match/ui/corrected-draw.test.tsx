import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, expect, onTestFinished, test, vi } from "vitest"
import type { Match } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { SESSION as ACCOUNT } from "../../group-shell/testing"
import { refusal } from "../../players/test-support"
import { button, changeElsewhere, ENDED, goalOf, matchWith, openMatch, PLACE, PLAYERS, ROUTES, startMatch, type OpenedMatch } from "./testing"

const auth = vi.hoisted(() => ({ getSession: vi.fn() }))
const navigation = { ...PLACE, push: vi.fn(), replace: vi.fn(), back: vi.fn() }
vi.mock("next/navigation", () => ({
  useParams: () => navigation,
  useRouter: () => navigation,
  useSearchParams: () => new URLSearchParams("tab=timeline"),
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

const TIEBREAK = ROUTES.events.replace("/events", "/tiebreak")
const NEXT = `/g/${PLACE.slug}/sessions/${PLACE.sessionId}/next`
const QUESTION = "Deu empate. Quem fica?"
const goal = goalOf(1, PLAYERS.ANA)
const red = matchWith([]).teams.b
const won = () => matchWith([goal], { ...ENDED, number: 1 })
const tiedAgain = (fields: Partial<Match> = {}) =>
  matchWith([], { ...ENDED, number: 1, status: "awaiting_tiebreak", voidedEventIds: [goal.id], ...fields })
const chosen = () => matchWith([], { ...ENDED, number: 1, voidedEventIds: [goal.id], advancingTeamId: red.id })

const settle = () => vi.advanceTimersByTime(500)
const idle = (api: OpenedMatch) => waitFor(() => expect(api.queryClient.isFetching() + api.queryClient.isMutating()).toBe(0))
const question = () => screen.queryByRole("dialog", { name: QUESTION })

/** The API answers the request and has the same match from then on. */
function answerWith(api: OpenedMatch, route: string, match: Match) {
  api.handlers[route] = () => {
    api.has.match = match
    return Response.json(match)
  }
}

test("a correction that leaves a draw asks who stays once its sheet closes, without a way back to the match", async () => {
  const api = await openMatch(won())
  answerWith(api, ROUTES.delete(goal.id), tiedAgain())
  answerWith(api, TIEBREAK, chosen())
  fireEvent.click(await screen.findByRole("button", { name: "Corrigir lance: Gol de Ana" }))
  await screen.findByRole("dialog", { name: "Corrigir lance" })
  settle()
  fireEvent.click(button("Excluir lance"))
  const deletion = within(await screen.findByRole("alertdialog"))
  settle()
  fireEvent.click(deletion.getByRole("button", { name: "Excluir lance" }))
  const dialog = await screen.findByRole("dialog", { name: QUESTION })
  fireEvent.click(button("Time Vermelho"))

  expect(screen.queryByTitle("Sua escolha")).toBeNull()
  expect(within(dialog).getAllByRole("button").map(({ textContent }) => textContent)).toEqual([
    "Time Amarelo",
    "Time Vermelho",
    "Confirmar",
  ])
  await idle(api)
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Corrigir lance" })).toBeNull())
  expect(dialog.contains(document.activeElement)).toBe(true)
  expect(navigation.replace).not.toHaveBeenCalled()

  settle()
  fireEvent.click(button("Time Vermelho"))
  fireEvent.click(button("Confirmar"))
  await waitFor(() => expect(navigation.replace.mock.calls).toEqual([[NEXT]]))
  expect(within(dialog).queryByRole("button", { name: "Cancelar" })).toBeNull()
  expect(api.writes().at(-1)).toEqual({
    route: TIEBREAK,
    body: { action: "advance", teamId: red.id, endedAt: ENDED.endedAt },
  })
})

test("the question waits until the sheet is out of the way, which would take the focus with it", async () => {
  const api = await openMatch(won())
  answerWith(api, ROUTES.delete(goal.id), tiedAgain())
  const opener = await screen.findByRole("button", { name: "Corrigir lance: Gol de Ana" })
  opener.focus()
  fireEvent.click(opener)
  await screen.findByRole("dialog", { name: "Corrigir lance" })
  settle()
  fireEvent.click(button("Excluir lance"))
  const deletion = within(await screen.findByRole("alertdialog"))
  settle()
  let finish = () => {}
  const finished = new Promise<void>((resolve) => (finish = resolve))
  Element.prototype.getAnimations = () => [{ finished } as unknown as Animation]
  onTestFinished(() => void Reflect.deleteProperty(Element.prototype, "getAnimations"))
  fireEvent.click(deletion.getByRole("button", { name: "Excluir lance" }))
  await screen.findByText("Lance excluído. Placar recalculado.")
  await idle(api)
  expect(question()).toBeNull()

  finish()
  await waitFor(() => expect(question()?.contains(document.activeElement)).toBe(true))
  expect(document.querySelectorAll("[data-slot=sheet-content]")).toHaveLength(0)
})

test("a correction from another device asks here too, and the choice made there leads on", async () => {
  const api = await openMatch(won(), { role: "moderator" })
  await changeElsewhere(api, tiedAgain())
  await waitFor(() => expect(question()).not.toBeNull())
  await changeElsewhere(api, chosen())

  await waitFor(() => expect(navigation.replace.mock.calls).toEqual([[NEXT]]))
  expect(screen.queryByText(/foi encerrada/)).toBeNull()
})

test("a device that still offers the way back is told that there is none", async () => {
  const text = "Essa partida já tinha sido encerrada e não volta. Escolha quem fica."
  const api = startMatch(tiedAgain({ canReopen: true }))
  await screen.findByRole("dialog", { name: QUESTION })
  await idle(api)
  settle()
  api.handlers[TIEBREAK] = () => {
    api.has.match = tiedAgain()
    return refusal(409, "match_cannot_reopen", text)
  }
  button("Cancelar").focus()
  fireEvent.click(button("Cancelar"))

  expect((await screen.findByRole("alert")).textContent).toBe(text)
  await waitFor(() => expect(screen.queryByRole("button", { name: "Cancelar" })).toBeNull())
  await idle(api)
  expect(screen.getByRole("alert").textContent).toBe(text)
  await waitFor(() => expect(question()?.contains(document.activeElement)).toBe(true))
})
