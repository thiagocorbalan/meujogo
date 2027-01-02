import type { TeamStanding } from "@meujogo/shared"
import { describe, expect, it } from "vitest"
import { StandingsChangedError } from "../domain/match-errors.js"
import type { MatchSummary } from "../domain/match.js"
import type { Session } from "../domain/session.js"
import { CloseSession } from "./close-session.js"
import type { RosterTeam } from "./ports/attendance-roster.js"

const REF = { groupId: "racha", sessionId: "tonight" }

const SESSION: Session = {
  ...{ id: REF.sessionId, startsAt: new Date(0), status: "in_progress" },
  matchFormat: "short",
  plannedMatches: 6,
  venue: { id: "arena", name: null, address: null, mapsUrl: null },
  config: {
    ...{ fieldPlayersPerTeam: 3, maxTeams: 3, sessionDurationMin: 60 },
    ...{ matchDurationMin: 10, changeoverEnabled: false, changeoverMin: 2 },
    ...{ goalkeeperMode: "fixed", rotationMode: "two_in_a_row" },
    ...{ leftoverPolicy: "rotate_loser", assistsEnabled: true },
    ...{ drawMode: "balanced", eloKFactor: 32 },
  },
}

const matchOf = (id: string): MatchSummary => ({
  ...{ id, number: 1, status: "finished", teamAId: "a", teamBId: "b" },
  ...{ advancingTeamId: null, queueTeamId: null },
  ...{ startedAt: new Date(0), endedAt: new Date(1) },
})

const teamOf = (id: string): RosterTeam => ({
  ...{ id, name: id, colorName: id, colorHex: "#000000" },
  ...{ position: 1, matchesBeforeCreation: null },
})

const goalOf = (teamId: string) => ({ type: "goal", teamId }) as const

/** Team "a" won the only match by a goal. */
const NIGHT = {
  session: SESSION,
  matches: [matchOf("m1")],
  teams: [teamOf("a"), teamOf("b")],
  events: new Map([["m1", [goalOf("a")]]]),
}

const SEEN: TeamStanding[] = [
  {
    ...{ teamId: "a", position: 1, points: 3, matches: 1 },
    ...{ wins: 1, draws: 0, losses: 0 },
    ...{ goalsFor: 1, goalsAgainst: 0, goalDifference: 1 },
  },
  {
    ...{ teamId: "b", position: 2, points: 0, matches: 1 },
    ...{ wins: 0, draws: 0, losses: 1 },
    ...{ goalsFor: 0, goalsAgainst: 1, goalDifference: -1 },
  },
]

function closing(change: Partial<typeof NIGHT> = {}) {
  const night = { ...NIGHT, ...change }
  const effects: string[] = []
  const noting = (name: string) => async () => {
    effects.push(name)
  }
  const useCase = new CloseSession(
    { run: (work) => work() },
    { lock: async () => night.session },
    { listMatches: async () => night.matches },
    { listStays: async () => [] },
    { lockAll: async () => undefined },
    { read: async () => ({ players: [], teams: night.teams }) },
    { listScoringEvents: async () => night.events },
    {
      saveStandings: noting("saveStandings"),
      saveElo: noting("saveElo"),
      applyElo: noting("applyElo"),
      closeSession: noting("closeSession"),
    },
    () => new Date(0),
    { publish: () => effects.push("publish") }
  )
  const close = (standings: readonly TeamStanding[]) =>
    useCase.execute({ ...REF, role: "admin", standings })
  return { close, effects }
}

describe("closing with the standings that were seen", () => {
  it("saves and tells when they are still the same", async () => {
    const { close, effects } = closing()

    await expect(close(SEEN)).resolves.toMatchObject({ status: "closed" })

    expect(effects).toEqual([
      ...["saveStandings", "saveElo", "applyElo", "closeSession"],
      "publish",
    ])
  })

  it.each([
    ["a corrected goal", { events: new Map([["m1", [goalOf("b")]]]) }],
    ["a new match", { matches: [matchOf("m1"), matchOf("m2")] }],
    ["a new team", { teams: [...NIGHT.teams, teamOf("c")] }],
  ])("saves and tells nothing after %s", async (_what, change) => {
    const { close, effects } = closing(change)

    await expect(close(SEEN)).rejects.toThrow(StandingsChangedError)

    expect(effects).toEqual([])
  })
})
