import { cleanup, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { ChangeGoalkeeperRequest, Match, SubstituteInMatchRequest } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { SESSION as ACCOUNT } from "../../group-shell/testing"
import { lineupSinceStart } from "../../lineup/lineup-since-start"
import { offered } from "../../lineup/testing"
import { choose, openLineup, OUTSIDE, tap } from "./lineup-testing"
import { matchWith, PLACE, PLAYERS } from "./testing"

const { KEEPER, ANA, CAIO } = PLAYERS
const { GIL, EVA, IVO, KIM } = OUTSIDE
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

const { a, b } = matchWith([]).teams
const sent = <Request,>(api: { writes: () => { body: unknown }[] }) => api.writes()[0]?.body as Request
const heading = (name: string) => screen.queryByRole("heading", { name })

/** Ana gave the place to Gil, and Caio to Eva. */
const BOTH_LEFT: Partial<Match> = {
  teams: {
    a: { ...a, players: [KEEPER, { ...GIL, role: "outfield" }] },
    b: { ...b, players: [{ ...EVA, role: "outfield" }] },
  },
  people: [KEEPER, ANA, CAIO, GIL, EVA],
  participations: [
    { playerId: KEEPER.id, teamId: a.id, role: "goalkeeper", enteredAtS: 0, leftAtS: null },
    { playerId: ANA.id, teamId: a.id, role: "outfield", enteredAtS: 0, leftAtS: 30 },
    { playerId: GIL.id, teamId: a.id, role: "outfield", enteredAtS: 30, leftAtS: null },
    { playerId: CAIO.id, teamId: b.id, role: "outfield", enteredAtS: 0, leftAtS: 30 },
    { playerId: EVA.id, teamId: b.id, role: "outfield", enteredAtS: 30, leftAtS: null },
  ],
}

/** Ana improvises in the goal, with three in the line. */
const improvised = {
  a: { ...a, players: [{ ...ANA, role: "goalkeeper" as const }, ...[GIL, EVA, IVO].map((one) => ({ ...one, role: "outfield" as const }))] },
  b,
}
const ANA_IN_GOAL: Partial<Match> = { teams: improvised, ...lineupSinceStart(improvised) }

test("who left comes back first in the list, only to the own team, and is not asked for how long", async () => {
  const api = await openLineup({ match: BOTH_LEFT })
  await choose("Substituir jogador")
  tap(/Gil$/)
  expect(Object.entries(offered())[0]).toEqual(["Do time", ["Ana"]])
  tap(/Ana$/)
  expect(screen.getByRole("group", { name: "Motivo" })).toBeDefined()
  expect(screen.queryByRole("group", { name: "Tipo" })).toBeNull()
  tap("Substituir")

  await screen.findByText("Ana entrou no lugar de Gil.")
  await waitFor(() =>
    expect(sent<SubstituteInMatchRequest>(api)).toMatchObject({
      outPlayerId: GIL.id,
      inPlayerId: ANA.id,
      reason: "none",
      type: "temporary",
    })
  )
})

test("who left takes the line of who goes to the goal", async () => {
  const api = await openLineup({ mode: "fixed", match: BOTH_LEFT })
  await choose("Trocar goleiro")
  tap("Lado esquerdo")
  tap(/Gil$/)
  expect(Object.entries(offered())[0]).toEqual(["Do time", ["Ana"]])
  tap(/Ana$/)

  await waitFor(() =>
    expect(sent<ChangeGoalkeeperRequest>(api)).toMatchObject({ inPlayerId: GIL.id, replacementPlayerId: ANA.id })
  )
})

describe("who improvised in the goal, when somebody from outside takes it", () => {
  async function putKimInGoal(fieldPlayersPerTeam: number) {
    const api = await openLineup({ mode: "fixed", fieldPlayersPerTeam, match: ANA_IN_GOAL })
    await choose("Trocar goleiro")
    tap("Lado esquerdo")
    tap(/Kim$/)
    return api
  }

  test("can go to the line that is one short", async () => {
    const api = await putKimInGoal(4)
    expect(heading("Quem entra na linha?")).toBeDefined()
    expect(offered()).toEqual({ "Do time": ["Ana"] })
    tap(/Ana$/)

    await waitFor(() =>
      expect(sent<ChangeGoalkeeperRequest>(api)).toMatchObject({
        outPlayerId: ANA.id,
        inPlayerId: KIM.id,
        replacementPlayerId: ANA.id,
      })
    )
  })

  test("leaves without a question when the line is full", async () => {
    const api = await putKimInGoal(3)

    await waitFor(() => expect(sent<ChangeGoalkeeperRequest>(api)).toMatchObject({ outPlayerId: ANA.id, inPlayerId: KIM.id }))
    expect(sent<ChangeGoalkeeperRequest>(api)).not.toHaveProperty("replacementPlayerId")
  })
})

test("the guest who gives the goal to the line goes to it as somebody of a team that waits", async () => {
  const teams = { a: { ...a, players: [{ ...EVA, role: "goalkeeper" as const }, { ...ANA, role: "outfield" as const }] }, b }
  const api = await openLineup({ mode: "fixed", match: { teams, ...lineupSinceStart(teams) } })
  await choose("Trocar goleiro")
  tap("Lado esquerdo")
  tap(/Ana$/)
  expect(offered()).toEqual({ "Na fila": ["Gil"], "Times esperando": ["EvaTime Preto"] })
  tap(/EvaTime Preto$/)

  await waitFor(() =>
    expect(sent<ChangeGoalkeeperRequest>(api)).toMatchObject({ inPlayerId: ANA.id, replacementPlayerId: EVA.id })
  )
})
