import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { GroupRole, NextMatch, Session } from "@meujogo/shared"
import { settle } from "../../../../../../../features/access/test-support"
import { SESSION } from "../../../../../../../features/group-shell/testing"
import { FakeEventSource } from "../../../../../../../features/live/test-support"
import { renderInGroup, SLUG, stubApi } from "../../../../../../../features/players/test-support"
import {
  identityOf,
  nextMatchOf,
  playedMatchOf,
  sessionOf,
  SESSIONS_PATH,
  sessionTeamsOf,
} from "../../../../../../../features/sessions/test-support"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", sessionId: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug, sessionId: navigation.sessionId }),
  useRouter: () => navigation,
  useSelectedLayoutSegments: () => ["sessions", navigation.sessionId],
}))
vi.mock("../../../../../../../lib/auth-client", () => ({ authClient: auth }))

const [ana, caio, enzo] = [identityOf("Ana"), identityOf("Caio"), identityOf("Enzo")]
const teams = sessionTeamsOf([ana], [caio])
const session = sessionOf({ status: "in_progress", teams, matches: [playedMatchOf()] })
const PATH = `${SESSIONS_PATH}/${session.id}`
const NEXT = `GET ${PATH}/next-match`
const NEXT_SCREEN = `/g/${SLUG}/sessions/${session.id}/next`
const leaving = nextMatchOf({
  step: "leaving",
  waitingTeams: [],
  queue: [enzo],
  rotation: { team: teams[0]!, canChangeTeam: false, entering: [enzo], leavingCount: 1, canLeave: [ana] },
})

const hero = () => document.querySelector('[data-slot="hero"]')?.textContent
const prepare = () => screen.queryByRole("button", { name: "Preparar a partida 2" })
const whoLeaves = () => screen.queryByRole("link", { name: /Escolha quem sai/ })

async function open(role: GroupRole, next: NextMatch = nextMatchOf(), fields: Partial<Session> = {}) {
  const api = stubApi({
    [`GET ${PATH}`]: () => Response.json({ ...session, ...fields }),
    [NEXT]: () => Response.json(next),
  })
  renderInGroup(<Page />, role)
  await screen.findByRole("heading", { name: /^Partidas?$/ })
  return api
}

beforeEach(() => {
  auth.getSession.mockResolvedValue({ data: SESSION, error: null })
  navigation.slug = SLUG
  navigation.sessionId = session.id
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

test.each(["admin", "moderator"] as const)("the %s sees what comes next, and goes to prepare it", async (role) => {
  await open(role)

  await waitFor(() => expect(hero()).toContain("Próxima: Vermelho × Preto"))
  fireEvent.click(prepare()!)
  expect(navigation.push).toHaveBeenCalledWith(NEXT_SCREEN)
})

test("the player only sees what comes next", async () => {
  await open("player")

  await waitFor(() => expect(hero()).toContain("Próxima: Vermelho × Preto"))
  expect(prepare()).toBeNull()
})

test("after the last match nothing comes next", async () => {
  const api = await open("admin", nextMatchOf(), { plannedMatches: 1 })

  expect(hero()).toContain("1 de 1partida jogada")
  expect(prepare()).toBeNull()
  expect(api.reads().some(({ route }) => route === NEXT)).toBe(false)
})

describe("while nobody chose who leaves", () => {
  test("the admin is called to choose, as soon as it is asked", async () => {
    const api = await open("admin")
    await waitFor(() => expect(hero()).toContain("Próxima"))
    expect(whoLeaves()).toBeNull()
    api.handlers[NEXT] = () => Response.json(leaving)
    FakeEventSource.last.update({ changes: ["session"] })

    await waitFor(() => expect(whoLeaves()?.getAttribute("href")).toBe(NEXT_SCREEN))
    expect(whoLeaves()?.textContent).toContain("Entra no Time Amarelo: 1 da fila")
  })

  test.each(["moderator", "player"] as const)("the %s is not", async (role) => {
    await open(role, leaving)

    await waitFor(() => expect(hero()).toContain("Próxima"))
    expect(whoLeaves()).toBeNull()
  })
})

test("what came before the end of the last match is not shown as the next one", async () => {
  const api = await open("admin", nextMatchOf({ lastMatchId: null }))

  await waitFor(() => expect(api.reads().some(({ route }) => route === NEXT)).toBe(true))
  await act(settle)
  expect(prepare()).not.toBeNull()
  expect(hero()).not.toContain("Próxima")
})

test("a correction elsewhere that leaves a draw takes the place of what comes next, until somebody chooses", async () => {
  const api = await open("admin")
  await waitFor(() => expect(hero()).toContain("Próxima"))
  const serve = (fields: Partial<Session>, next: NextMatch) => {
    api.handlers[`GET ${PATH}`] = () => Response.json({ ...session, ...fields })
    api.handlers[NEXT] = () => Response.json(next)
    FakeEventSource.last.update({ changes: ["session", "match"], matchId: playedMatchOf().id })
  }
  serve(
    { matches: [playedMatchOf({ status: "awaiting_tiebreak", score: { a: 0, b: 0 } })] },
    nextMatchOf({ step: "tiebreak", suggestion: null, waitingTeams: [] })
  )

  await waitFor(() => expect(hero()).toContain("Partida 1 empatada. Falta escolher quem fica."))
  expect(hero()).not.toMatch(/Próxima|Ao vivo|em andamento/)
  expect(prepare()).toBeNull()
  serve({ matches: [playedMatchOf({ score: { a: 0, b: 0 }, advancingTeamId: teams[1]!.id })] }, nextMatchOf())

  await waitFor(() => expect(hero()).toContain("Próxima: Vermelho × Preto"))
  expect(prepare()).not.toBeNull()
})
