import { cleanup, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import type { Match, SubstituteInMatchRequest } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { SESSION as ACCOUNT } from "../../group-shell/testing"
import { offered } from "../../lineup/testing"
import { choose, openLineup, OUTSIDE, tap } from "./lineup-testing"
import { matchWith, PLACE, PLAYERS } from "./testing"

const { KEEPER, ANA, CAIO } = PLAYERS
const { GIL, EVA } = OUTSIDE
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
const sent = (api: { writes: () => { body: unknown }[] }) => api.writes()[0]?.body as SubstituteInMatchRequest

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
    expect(sent(api)).toMatchObject({
      outPlayerId: GIL.id,
      inPlayerId: ANA.id,
      reason: "none",
      type: "temporary",
    })
  )
})
