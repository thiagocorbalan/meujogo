import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { GroupRole, Match, NextMatch, Session, SessionMatch } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { SESSION as ACCOUNT } from "../../group-shell/testing"
import { identityOf, later } from "../../sessions/test-support"
import { button, changeElsewhere, ENDED, goalOf, idle, lost, matchWith, nextWith, openMatch, PLACE, PLAYERS, ROUTES, SESSION, type OpenedMatch } from "./testing"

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
  auth.getSession.mockResolvedValue({ data: ACCOUNT, error: null })
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

const NEXT = "Próxima: Vermelho × Preto"
const TIED: Partial<Match>[] = [{ status: "awaiting_tiebreak", endedAt: ENDED.endedAt }]
const nextReads = (api: OpenedMatch) => api.reads().filter(({ route }) => route === ROUTES.next)
const listed = (fields: Partial<SessionMatch> = {}): SessionMatch => ({ ...SESSION.matches[0]!, ...fields })
const buttons = () => screen.getAllByRole("button").map((one) => one.getAttribute("aria-label") ?? one.textContent)

/** Ends with the player on the screen. */
async function watchTheEnd(next: NextMatch = nextWith()) {
  const api = await openMatch(matchWith([]), { role: "player" })
  await idle(api)
  expect(nextReads(api)).toHaveLength(0)
  api.has.next = next
  await changeElsewhere(api, matchWith([], ENDED))
  await screen.findByText("Encerrada")
  return api
}

describe("between two matches, who only watches", () => {
  test("is told of the next one, with nothing to do about it", async () => {
    const api = await watchTheEnd()

    expect(await screen.findByText(NEXT)).toBeDefined()
    expect(buttons()).toEqual(["Voltar"])
    expect(screen.getByRole("link", { name: "Abrir o jogo" })).toBeDefined()
    expect(api.writes()).toEqual([])
    await idle(api)
    expect(nextReads(api)).toHaveLength(1)
  })

  test("is told of the next one once it is chosen", async () => {
    const api = await watchTheEnd(nextWith({ step: "leaving" }))
    await screen.findByText("Falta escolher quem sai.")
    api.has.next = nextWith({ serverNow: "2026-11-10T23:13:00.000Z" })
    await changeElsewhere(api, matchWith([], ENDED))

    expect(await screen.findByText(NEXT)).toBeDefined()
    expect(screen.queryByText(/Falta escolher/)).toBeNull()
  })

  test("waits for an answer that is not from before the end", async () => {
    const api = await watchTheEnd(nextWith({ lastMatchId: "77777777-7777-4777-8777-000000000003" }))
    await idle(api)
    expect(screen.queryByText(NEXT)).toBeNull()
    expect(screen.getByText("Carregando a próxima partida")).toBeDefined()
    api.has.next = nextWith({ serverNow: "2026-11-10T23:13:00.000Z" })
    await changeElsewhere(api, matchWith([], ENDED))

    expect(await screen.findByText(NEXT)).toBeDefined()
  })

  test("keeps the score when the next one cannot be read, and can try again without losing the button", async () => {
    const api = await openMatch(matchWith([goalOf(1, PLAYERS.ANA)], ENDED), { role: "player" })
    api.handlers[ROUTES.next] = lost
    await api.queryClient.resetQueries({ queryKey: ["groups", PLACE.slug, "sessions", "next-match"] })
    const retry = await screen.findByRole("button", { name: "Tentar de novo" }, { timeout: 3000 })
    expect(screen.getByLabelText("Time Amarelo 1, Time Vermelho 0")).toBeDefined()
    expect(screen.getByText("Não deu para ver a próxima partida.")).toBeDefined()

    const { response, answer } = later()
    api.handlers[ROUTES.next] = () => response
    retry.focus()
    fireEvent.click(retry)
    await waitFor(() => expect(button("Tentar de novo").getAttribute("aria-busy")).toBe("true"))
    expect(document.activeElement).toBe(button("Tentar de novo"))
    await act(async () => answer(Response.json(api.has.next)))

    expect(await screen.findByText(NEXT)).toBeDefined()
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull()
    expect(document.activeElement?.textContent).toBe(NEXT)
  })

  test("does not take the focus from where it was when the next one is read after all", async () => {
    const api = await openMatch(matchWith([], ENDED), { role: "player" })
    api.handlers[ROUTES.next] = lost
    await api.queryClient.resetQueries({ queryKey: ["groups", PLACE.slug, "sessions", "next-match"] })
    ;(await screen.findByRole("button", { name: "Tentar de novo" }, { timeout: 3000 })).focus()
    const back = button("Voltar")
    back.focus()
    api.handlers[ROUTES.next] = () => Response.json(api.has.next)
    await changeElsewhere(api, matchWith([], ENDED))

    expect(await screen.findByText(NEXT)).toBeDefined()
    expect(document.activeElement).toBe(back)
  })

  test("keeps the next one on the screen when it cannot be read again", async () => {
    const api = await watchTheEnd()
    await screen.findByText(NEXT)
    api.handlers[ROUTES.next] = lost
    await changeElsewhere(api, matchWith([], ENDED))
    await idle(api)

    expect(screen.getByText(NEXT)).toBeDefined()
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull()
  })

  test.each([
    ["seen", TIED],
    ["missed", []],
  ])("is not told the next one of before a tiebreak that was %s, and can try again", async (_, meanwhile) => {
    const api = await watchTheEnd()
    await screen.findByText(NEXT)
    for (const fields of meanwhile) await changeElsewhere(api, matchWith([], fields))
    const { response, answer } = later()
    api.handlers[ROUTES.next] = () => response
    api.has.match = matchWith([], { ...ENDED, advancingTeamId: SESSION.teams[0]!.id })
    act(() => void api.queryClient.invalidateQueries({ queryKey: ["groups", PLACE.slug, "sessions"] }))

    await screen.findByText("Carregando a próxima partida")
    expect(screen.queryByText(NEXT)).toBeNull()
    api.handlers[ROUTES.next] = lost
    await act(async () => answer(Response.json({}, { status: 500 })))
    await screen.findByRole("button", { name: "Tentar de novo" }, { timeout: 3000 })
    expect(screen.queryByText(NEXT)).toBeNull()
    api.handlers[ROUTES.next] = () =>
      Response.json(nextWith({ suggestion: { teamA: SESSION.teams[0]!, teamB: SESSION.teams[2]!, reason: "chosen_stays" } }))
    fireEvent.click(button("Tentar de novo"))

    expect(await screen.findByText("Próxima: Amarelo × Preto")).toBeDefined()
  })

  /** The first answer about what comes next is on its way when a correction changes how the match ended. */
  async function correctWhileReading(meanwhile: Partial<Match>[]) {
    const api = await openMatch(matchWith([]), { role: "player" })
    await idle(api)
    const [early, late] = [later(), later()]
    api.handlers[ROUTES.next] = () => early.response
    const change = async (fields: Partial<Match>) => {
      api.has.match = matchWith([], fields)
      await act(async () => {
        void api.queryClient.invalidateQueries({ queryKey: ["groups", PLACE.slug, "sessions"] })
        await new Promise((resolve) => setTimeout(resolve, 50))
      })
    }
    await change(ENDED)
    expect(nextReads(api)).toHaveLength(1)
    for (const fields of meanwhile) await change(fields)
    api.handlers[ROUTES.next] = () => late.response
    await change({ ...ENDED, advancingTeamId: SESSION.teams[0]!.id })
    await act(async () => {
      early.answer(Response.json(nextWith()))
      await new Promise((resolve) => setTimeout(resolve, 50))
    })
    expect(screen.queryByText(NEXT)).toBeNull()
    expect(screen.getByText("Carregando a próxima partida")).toBeDefined()
    return { ...api, answer: (response: Response) => act(async () => late.answer(response)) }
  }
  const AFTER = nextWith({ suggestion: { teamA: SESSION.teams[0]!, teamB: SESSION.teams[2]!, reason: "chosen_stays" } })

  test.each([
    ["seen", TIED],
    ["missed", []],
  ])("is not told what a read from before a tiebreak that was %s brings late", async (_, meanwhile) => {
    const api = await correctWhileReading(meanwhile)
    await api.answer(Response.json(AFTER))

    expect(await screen.findByText("Próxima: Amarelo × Preto")).toBeDefined()
    expect(nextReads(api)).toHaveLength(2)
  })

  test("can try again when the read that replaces a late one fails", async () => {
    const api = await correctWhileReading([])
    api.handlers[ROUTES.next] = lost
    await api.answer(Response.json({}, { status: 500 }))
    await screen.findByRole("button", { name: "Tentar de novo" }, { timeout: 3000 })
    expect(screen.queryByText(NEXT)).toBeNull()
    api.handlers[ROUTES.next] = () => Response.json(AFTER)
    fireEvent.click(button("Tentar de novo"))

    expect(await screen.findByText("Próxima: Amarelo × Preto")).toBeDefined()
  })

  test("is back to the match when whoever operates reopens it", async () => {
    const api = await watchTheEnd()
    await screen.findByText(NEXT)
    await changeElsewhere(api, matchWith([]))

    expect(await screen.findByText("Ao vivo")).toBeDefined()
    expect(screen.queryByText(NEXT)).toBeNull()
  })
})

test.each<[string, GroupRole, Partial<Session>]>([
  ["a match that is not the last one", "player", { matches: [listed(), listed({ id: "77777777-7777-4777-8777-000000000005", number: 5 })] }],
  ["a session that is over", "player", { status: "closed" }],
  ["who operates", "moderator", {}],
])("nothing is asked about what comes next for %s", async (_, role, fields) => {
  const api = await openMatch(matchWith([], ENDED), { role, session: { ...SESSION, ...fields } })
  await idle(api)

  expect(nextReads(api)).toHaveLength(0)
  expect(screen.queryByText(/próxima/i)).toBeNull()
})

test("the assist of somebody who did not play in the match is on the timeline", async () => {
  const gil = identityOf("Gil")
  const goals = [
    goalOf(1, PLAYERS.ANA, { relatedPlayerId: gil.id }),
    goalOf(2, PLAYERS.CAIO, { relatedPlayerId: identityOf("Duda").id }),
  ]
  const match = matchWith(goals, ENDED)
  await openMatch({ ...match, people: [...match.people, gil] }, { role: "player" })

  expect(screen.getByText("Gol de Ana · assist. Gil")).toBeDefined()
  expect(screen.getByText("Gol de Caio · assist. Jogador")).toBeDefined()
})
