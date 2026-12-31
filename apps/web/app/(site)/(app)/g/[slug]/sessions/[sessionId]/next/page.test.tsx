import type { GroupRole, NextMatch, Session } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { cleanup, fireEvent, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { SESSION } from "../../../../../../../../features/group-shell/testing"
import { refusal, renderInGroup, SLUG, stubApi } from "../../../../../../../../features/players/test-support"
import {
  black,
  button,
  leaving,
  pass,
  red,
  ROUTES,
  session,
  SETTLED_MS,
  tap,
  teams,
  twoTeams,
  yellow,
} from "../../../../../../../../features/sessions/next-match-test-support"
import { matchOf, nextMatchOf, playedMatchOf } from "../../../../../../../../features/sessions/test-support"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", sessionId: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug, sessionId: navigation.sessionId }),
  useRouter: () => navigation,
  useSelectedLayoutSegments: () => ["sessions", navigation.sessionId, "next"],
}))
vi.mock("../../../../../../../../lib/auth-client", () => ({ authClient: auth }))

const GAME = `/g/${SLUG}/sessions/${session.id}`
const started = matchOf({ id: "77777777-7777-4777-8777-000000000002", number: 2 })
const MATCH = `${GAME}/matches/${started.id}`
const START = "Começar a partida 2"

beforeEach(() => {
  vi.useFakeTimers()
  auth.getSession.mockResolvedValue({ data: SESSION, error: null })
  navigation.slug = SLUG
  navigation.sessionId = session.id
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

async function open(next: NextMatch = nextMatchOf(), fields: Partial<Session> = {}, role: GroupRole = "admin") {
  const api = stubApi({
    [ROUTES.session]: () => Response.json({ ...session, ...fields }),
    [ROUTES.next]: () => Response.json(next),
  })
  const queryClient = renderInGroup(<Page />, role)
  await pass(SETTLED_MS + 50)
  return { ...api, queryClient }
}

const hero = () => document.querySelector('[data-slot="hero"]')?.textContent
const card = () => document.querySelector('[data-slot="matchup-card"]')?.textContent
const choose = (side: string, name: string) =>
  fireEvent.click(within(screen.getByRole("group", { name: side })).getByRole("button", { name }))

async function swap(side: string, name: string) {
  await tap("Trocar times")
  choose(side, name)
  await pass(0)
  await tap("Fechar")
}

describe("what the screen shows", () => {
  test.each(["admin", "moderator"] as const)("the %s sees the match to come, why, and who waits", async (role) => {
    await open(nextMatchOf(), {}, role)

    expect(screen.getByText("Partida 2 de 6")).toBeDefined()
    expect(hero()).toContain("2 de 6próxima partida")
    expect(hero()).toContain("Partida 1: Amarelo 0 × 1 Vermelho")
    expect(card()).toContain("Vermelho × Preto" + "Amarelo perdeu e sai.")
    const waiting = within(screen.getByRole("heading", { name: "Aguardando" }).closest("section")!)
    expect(waiting.getAllByRole("listitem").map(({ textContent }) => textContent)).toEqual(["Time Amarelo"])
    expect(button(START).getAttribute("aria-disabled")).toBeNull()
  })

  test("the player is told who prepares the match, and is led to the game", async () => {
    const api = await open(nextMatchOf(), {}, "player")

    expect(screen.getByText("Só quem é admin ou moderador prepara a partida.")).toBeDefined()
    expect(screen.getByRole("link", { name: "Abrir o jogo" }).getAttribute("href")).toBe(GAME)
    expect(api.reads()).toEqual([])
  })

  test("after the last match there is nothing to start, and all that is left is to close the session", async () => {
    const over = nextMatchOf({ step: "limit_reached", suggestion: null, waitingTeams: [] })
    await open(over, { plannedMatches: 1 })

    expect(hero()).toContain("1 de 1partidas jogadas")
    expect(screen.queryByRole("button", { name: /^Começar/ })).toBeNull()
    expect(button("Encerrar a sessão")).toBeDefined()
    expect(card()).toBeUndefined()
  })

  test("the changeover counts by the clock of the server, goes away, and never holds the match", async () => {
    await open(nextMatchOf({ changeoverEndsAt: "2026-11-10T23:12:30.000Z", serverNow: "2026-11-10T23:12:00.000Z" }))
    expect(hero()).toMatch(/Troca 0:(29|30)/)
    expect(button(START).getAttribute("aria-disabled")).toBeNull()

    await pass(30_000)
    expect(hero()).not.toContain("Troca")
  })

  test.each([
    ["is over", { status: "closed" as const }, GAME],
    ["waits for the tiebreak", { matches: [playedMatchOf({ status: "awaiting_tiebreak" })] }, `${GAME}/matches/${playedMatchOf().id}`],
  ])("a game that %s leads to where it goes on", async (_, fields, path) => {
    await open(nextMatchOf({ step: null, suggestion: null, waitingTeams: [] }), fields)

    expect(navigation.replace).toHaveBeenCalledWith(path)
  })

  test("what cannot be read can be tried again", async () => {
    const { handlers } = await open()
    cleanup()
    handlers[ROUTES.next] = () => refusal(500, "internal", "Algo deu errado.")
    renderInGroup(<Page />, "admin")
    await pass(5_000)
    handlers[ROUTES.next] = () => Response.json(nextMatchOf())
    await tap("Tentar de novo")

    expect(card()).toContain("Vermelho × Preto")
  })
})

describe("the teams", () => {
  test("can be traded for one that waits, or trade sides, and the suggestion stays in sight", async () => {
    const api = await open()
    await swap("Time B", "Time Amarelo")
    expect(card()).toContain("Vermelho × Amarelo" + "Sugestão: Vermelho × Preto")

    await swap("Time A", "Time Amarelo")
    expect(card()).toContain("Amarelo × Vermelho")
    api.handlers[ROUTES.start] = () => Response.json(started)
    await pass(SETTLED_MS)
    await tap(START)

    expect(api.writes()).toEqual([{ route: ROUTES.start, body: { teamAId: yellow.id, teamBId: red.id } }])
  })

  test("are always the same when there are only two", async () => {
    const sameTeams = { teamA: yellow, teamB: red, reason: "same_teams" as const }
    await open(nextMatchOf({ suggestion: sameTeams, waitingTeams: [] }), { teams: [yellow, red] })

    expect(card()).toContain("Com 2 times, jogam sempre os mesmos.")
    expect(screen.queryByRole("button", { name: "Trocar times" })).toBeNull()
  })

  test("that were traded are not lost without asking", async () => {
    await open()
    await swap("Time B", "Time Amarelo")
    await tap("Voltar")

    expect(screen.getByRole("alertdialog", { name: "Sair sem salvar?" })).toBeDefined()
    expect(navigation.replace).not.toHaveBeenCalled()
  })
})

describe("starting the match", () => {
  test("starts the two that are shown, once, and leads to it", async () => {
    const api = await open()
    api.handlers[ROUTES.start] = () => Response.json(started)
    fireEvent.click(button(START))
    fireEvent.click(button(START))
    await pass(50)

    expect(api.writes()).toEqual([{ route: ROUTES.start, body: { teamAId: red.id, teamBId: black.id } }])
    expect(navigation.replace).toHaveBeenCalledWith(MATCH)
  })

  test("the first taps, of who just got here, start nothing", async () => {
    const api = stubApi({
      [ROUTES.session]: () => Response.json(session),
      [ROUTES.next]: () => Response.json(nextMatchOf()),
    })
    renderInGroup(<Page />, "admin")
    await pass(50)
    await tap(START)

    expect(api.writes()).toEqual([])
  })

  test("a refusal is told, and everything is read again", async () => {
    const api = await open()
    api.handlers[ROUTES.start] = () => {
      api.handlers[ROUTES.next] = () => Response.json(leaving())
      api.handlers[ROUTES.session] = () => Response.json({ ...session, ...twoTeams })
      return refusal(409, "rotation_pending", "Falta escolher quem sai.")
    }
    await tap(START)

    expect(screen.getByText("Falta escolher quem sai.")).toBeDefined()
    expect(screen.getByRole("heading", { name: "Rodízio da fila" })).toBeDefined()
  })

  test("refused because somebody else started first, leads to the match of that person", async () => {
    const api = await open()
    const theirs = playedMatchOf({ id: started.id, number: 2, status: "in_progress" })
    api.handlers[ROUTES.start] = () => {
      api.handlers[ROUTES.session] = () => Response.json({ ...session, matches: [playedMatchOf(), theirs] })
      return refusal(409, "match_in_progress", "Já tem uma partida rolando.")
    }
    await tap(START)

    expect(navigation.replace).toHaveBeenCalledWith(MATCH)
    expect(api.writes()).toHaveLength(1)
  })

  describe("with an empty goal", () => {
    const missing = nextMatchOf({ missingGoalkeeperSlots: teams.map(({ id }) => ({ teamId: id })) })
    const question = (team: string) => screen.queryByRole("dialog", { name: `${team} está sem goleiro` })

    test("asks about each of the two, only to play like that, and then starts", async () => {
      const api = await open(missing)
      api.handlers[ROUTES.start] = () => Response.json(started)
      await tap(START)
      const first = within(question("Time Vermelho")!)
      expect(first.getAllByRole("listitem")).toHaveLength(1)
      expect(first.queryByText(/pôr alguém no gol/)).toBeNull()

      await tap(/^Jogar assim/)
      expect(question("Time Preto")).not.toBeNull()
      expect(api.writes()).toEqual([])
      await tap(/^Jogar assim/)
      expect(api.writes()).toHaveLength(1)
      expect(navigation.replace).toHaveBeenCalledWith(MATCH)
    })

    test("who closes the question starts nothing", async () => {
      const api = await open(missing)
      await tap(START)
      await tap("Fechar")

      expect(question("Time Vermelho")).toBeNull()
      expect(api.writes()).toEqual([])
    })
  })
})
