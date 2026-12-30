import type { GroupRole, NextMatch, Session } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { cleanup, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { SESSION } from "../../../../../../features/group-shell/testing"
import { renderInGroup, SLUG, stubApi } from "../../../../../../features/players/test-support"
import {
  enzo,
  gil,
  hear,
  pass,
  ROUTES,
  session,
  SETTLED_MS,
  tap,
  teams,
  withNewTeam,
} from "../../../../../../features/sessions/next-match-test-support"
import { later, matchOf, playedMatchOf } from "../../../../../../features/sessions/test-support"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", sessionId: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug, sessionId: navigation.sessionId }),
  useRouter: () => navigation,
  useSelectedLayoutSegments: () => ["sessions", navigation.sessionId],
}))
vi.mock("../../../../../../lib/auth-client", () => ({ authClient: auth }))

const FORM = "Formar Time Azul com a fila"
const second = playedMatchOf({ id: matchOf().id, number: 2, status: "in_progress" })
const playing = { matches: [playedMatchOf(), second] }
/** What the API answers while the 2nd match is played. */
const during = (newTeam: NextMatch["newTeam"]): NextMatch => ({
  ...withNewTeam(),
  step: null,
  lastMatchId: second.id,
  suggestion: null,
  waitingTeams: [],
  newTeam,
})
const offered = during(withNewTeam().newTeam)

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

async function open(role: GroupRole, fields: Partial<Session> = {}) {
  const api = stubApi({
    [ROUTES.session]: () => Response.json({ ...session, ...playing, ...fields }),
    [ROUTES.next]: () => Response.json(offered),
  })
  renderInGroup(<Page />, role)
  await pass(50)
  return api
}

test.each(["admin", "moderator"] as const)("while a match is played, the %s makes a team of the queue", async (role) => {
  const api = await open(role)
  api.handlers[ROUTES.formTeam] = () => {
    api.handlers[ROUTES.next] = () => Response.json(during(null))
    return Response.json(during(null))
  }
  await tap(FORM)
  // The teams of the game keep their colors, also without a match to come next to them.
  expect(within(screen.getByRole("dialog")).getByText("Time Amarelo")).toBeDefined()
  await pass(SETTLED_MS)
  await tap("Formar Time Azul")
  await pass(300)

  expect(api.writes().map(({ body }) => body)).toEqual([
    { vest: { name: "Azul", hex: "#2F6FD6" }, position: 4, enteringPlayerIds: [enzo.id, gil.id] },
  ])
  expect(screen.getByText("Time Azul formado.")).toBeDefined()
  expect(screen.queryByRole("dialog")).toBeNull()
  expect(screen.queryByRole("button", { name: FORM })).toBeNull()
})

test("the player is not offered to, and does not even ask", async () => {
  const api = await open("player")

  expect(screen.getByRole("link", { name: /Presença e fila/ })).toBeDefined()
  expect(screen.queryByRole("button", { name: FORM })).toBeNull()
  expect(api.reads().some(({ route }) => route === ROUTES.next)).toBe(false)
})

test("the team that was being formed is of no use once the last match starts", async () => {
  const api = await open("admin", { plannedMatches: 3 })
  await tap(FORM)
  const last = { ...second, id: "77777777-7777-4777-8777-000000000003", number: 3 }
  const matches = [playedMatchOf(), { ...second, status: "finished" as const }, last]
  api.handlers[ROUTES.session] = () => Response.json({ ...session, plannedMatches: 3, matches })
  await hear()

  expect(screen.queryByRole("dialog")).toBeNull()
  expect(screen.getByText("A última partida já começou.")).toBeDefined()
  expect(api.writes()).toEqual([])
})

test.each([
  ["closed", "encerrada"],
  ["canceled", "cancelada"],
] as const)("the color that was chosen is told as lost once the session is %s elsewhere", async (status, ending) => {
  const api = await open("admin")
  await tap(FORM)
  await tap("Branco")
  api.handlers[ROUTES.session] = () => Response.json({ ...session, ...playing, status })
  await hear()

  expect(screen.getByText(`A sessão foi ${ending}. O que você escolheu não foi salvo.`)).toBeDefined()
  expect(api.writes()).toEqual([])
})

test("a team that somebody else formed is told as such, even when its session gets here later", async () => {
  const api = await open("admin")
  await tap(FORM)
  const { response, answer } = later()
  api.handlers[ROUTES.next] = () => Response.json(during(null))
  api.handlers[ROUTES.session] = () => response
  await hear()
  expect(screen.queryByRole("dialog")).toBeNull()
  const blue = { ...teams[2], id: matchOf().id, position: 4, name: "Time Azul", colorName: "Azul", colorHex: "#2F6FD6" }
  answer(Response.json({ ...session, ...playing, teams: [...teams, { ...blue, players: [enzo, gil] }] }))
  await pass(50)

  expect(screen.getByText("Outra pessoa já formou esse time.")).toBeDefined()
  expect(screen.queryByText("A fila ainda não completa um time.")).toBeNull()
})
