import type { GroupRole, NextMatch, Session } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { cleanup, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import type { SettledAccess } from "../../../../../../../features/access/resolve-redirect"
import { SESSION } from "../../../../../../../features/group-shell/testing"
import { refusal, renderInGroup, SLUG, stubApi } from "../../../../../../../features/players/test-support"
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
} from "../../../../../../../features/sessions/next-match-test-support"
import { later, matchOf, playedMatchOf } from "../../../../../../../features/sessions/test-support"
import { ACCESS_QUERY_KEY } from "../../../../../../../lib/query-client"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", sessionId: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug, sessionId: navigation.sessionId }),
  useRouter: () => navigation,
  useSelectedLayoutSegments: () => ["sessions", navigation.sessionId],
}))
vi.mock("../../../../../../../lib/auth-client", () => ({ authClient: auth }))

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
const blue = { ...teams[2], id: matchOf().id, position: 4, name: "Time Azul", colorName: "Azul", colorHex: "#2F6FD6" }
const withBlue = { ...playing, teams: [...teams, { ...blue, players: [enzo, gil] }] }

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
  const queryClient = renderInGroup(<Page />, role)
  await pass(50)
  return { ...api, queryClient }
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
  expect(screen.queryByRole("alert")).toBeNull()
  expect(screen.queryByRole("dialog")).toBeNull()
  expect(screen.queryByRole("button", { name: FORM })).toBeNull()
})

test("the player is not offered to, and does not even ask", async () => {
  const api = await open("player")

  expect(screen.getByRole("link", { name: /Presença e fila/ })).toBeDefined()
  expect(screen.queryByRole("button", { name: FORM })).toBeNull()
  expect(api.reads().some(({ route }) => route === ROUTES.next)).toBe(false)
})

test("who becomes a player with the sheet open is not told that the queue is short, not even by confirming", async () => {
  const api = await open("moderator")
  api.handlers[ROUTES.formTeam] = () => {
    api.handlers[ROUTES.next] = () => Response.json(during(null))
    return refusal(403, "forbidden", "Você não pode fazer isso.")
  }
  await tap(FORM)
  await pass(SETTLED_MS)
  await tap("Formar Time Azul")
  const { queryClient } = api
  queryClient.setQueryData<SettledAccess>(ACCESS_QUERY_KEY, (access) =>
    access?.status === "signed_in"
      ? { ...access, groups: access.groups.map((group) => ({ ...group, role: "player" as const })) }
      : access
  )
  await pass(300)

  expect(api.writes()).toHaveLength(1)
  expect(screen.queryByRole("dialog")).toBeNull()
  expect(screen.queryByText("A fila ainda não completa um time.")).toBeNull()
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
  answer(Response.json({ ...session, ...withBlue }))
  await pass(50)

  expect(screen.getByText("Outra pessoa já formou esse time.")).toBeDefined()
  expect(screen.queryByText("A fila ainda não completa um time.")).toBeNull()
})

test("a team that may have been formed from here is not told as formed by somebody else", async () => {
  const api = await open("admin")
  api.handlers[ROUTES.formTeam] = () => {
    api.handlers[ROUTES.next] = () => Response.json(during(null))
    api.handlers[ROUTES.session] = () => Response.json({ ...session, ...withBlue })
    return Promise.reject(new TypeError("Failed to fetch"))
  }
  await tap(FORM)
  await pass(SETTLED_MS)
  await tap("Formar Time Azul")
  await pass(300)

  expect(screen.queryByRole("dialog")).toBeNull()
  expect(screen.getByText("Esse time já foi formado.")).toBeDefined()
  expect(screen.queryByText(/Outra pessoa/)).toBeNull()
})

test("the color of a team that somebody else formed with the sheet closed is not told as lost", async () => {
  const api = await open("admin")
  await tap(FORM)
  await tap("Branco")
  await tap("Fechar")
  api.handlers[ROUTES.next] = () => Response.json(during(null))
  api.handlers[ROUTES.session] = () => Response.json({ ...session, ...withBlue })
  await hear()
  api.handlers[ROUTES.session] = () => Response.json({ ...session, ...withBlue, status: "closed" })
  await hear()

  expect(screen.queryByText(/não foi salvo/)).toBeNull()
})
