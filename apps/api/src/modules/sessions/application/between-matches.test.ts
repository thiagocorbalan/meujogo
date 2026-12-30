import type { LeftoverMove, ScoringEvent } from "@meujogo/engines"
import { describe, expect, it } from "vitest"
import type { MatchSummary } from "../domain/match.js"
import type { Session } from "../domain/session.js"
import { BetweenMatchesReader } from "./between-matches.js"
import type { RosterPlayer, RosterTeam } from "./ports/attendance-roster.js"

const START = new Date("2026-12-29T23:00:00Z")
const ref = { groupId: "group_1", sessionId: "tonight" }

const SESSION: Session = {
  id: "tonight",
  startsAt: START,
  status: "in_progress",
  plannedMatches: 6,
  venue: { id: "venue_1", name: null, address: null, mapsUrl: null },
  config: {
    fieldPlayersPerTeam: 2,
    maxTeams: 4,
    sessionDurationMin: 60,
    matchDurationMin: 10,
    changeoverEnabled: false,
    changeoverMin: 2,
    goalkeeperMode: "fixed",
    rotationMode: "two_in_a_row",
    leftoverPolicy: "rotate_loser",
    assistsEnabled: true,
    drawMode: "balanced",
    eloKFactor: 32,
  },
}

const teamOf = (
  id: string,
  position: number,
  matchesBeforeCreation: number | null = null
): RosterTeam => ({
  ...{ id, position, matchesBeforeCreation },
  ...{ name: id, colorName: id, colorHex: "#1C1426" },
})

const playerOf = (
  id: string,
  place: Partial<RosterPlayer> = {}
): RosterPlayer => ({
  ...{ id, name: id, nickname: null, userId: null, avatarKey: null },
  ...{ type: "regular", elo: 1200, position: "outfield" },
  ...{ registration: "active", answer: "confirmed" },
  ...{ queuePosition: null, teamId: null },
  ...place,
})

const MATCH: MatchSummary = {
  ...{ id: "match_1", number: 1, status: "finished" },
  ...{ teamAId: "yellow", teamBId: "red" },
  ...{ advancingTeamId: null, queueTeamId: null },
  ...{ startedAt: START, endedAt: START },
}

/** Yellow won the only match, and one player is in the queue. */
function reading({
  teams = [teamOf("yellow", 1), teamOf("red", 2)],
  match = {},
  events = [{ type: "goal", teamId: "yellow" }],
  moves = [],
  corrected = {},
}: {
  teams?: RosterTeam[]
  match?: Partial<MatchSummary>
  events?: ScoringEvent[]
  moves?: LeftoverMove[]
  /** What a correction changed in the match once the events were read. */
  corrected?: Partial<MatchSummary>
} = {}) {
  let hasReadEvents = false
  const players = [
    playerOf("ana", { teamId: "yellow" }),
    playerOf("bia", { teamId: "red" }),
    playerOf("caio", { answer: "queued", queuePosition: 1 }),
  ]
  return new BetweenMatchesReader(
    { read: async () => ({ players, teams }) },
    {
      listMatches: async () => [
        { ...MATCH, ...match, ...(hasReadEvents && corrected) },
      ],
      findMatch: async () => null,
      listParticipations: async () => [],
    },
    {
      listEvents: async () => [],
      listScoringEvents: async () => {
        hasReadEvents = true
        return new Map([["match_1", events]])
      },
    },
    { listMoves: async () => moves }
  ).read(ref, SESSION)
}

describe("BetweenMatchesReader", () => {
  it("leaves out a team formed after the matches that it read", async () => {
    const teams = [teamOf("yellow", 1), teamOf("red", 2)]
    const { roster } = await reading({
      teams: [...teams, teamOf("late", 3, 2)],
    })
    expect(roster.teams).toEqual(teams)
  })

  it("the queue enters the team that the score says", async () => {
    expect(await reading()).toMatchObject({
      step: "leaving",
      rotation: { teamId: "red", enteringPlayerIds: ["caio"] },
      canChooseQueueTeam: false,
    })
  })

  it("after a draw, waits for the choice, and keeps it open once made", async () => {
    expect(await reading({ events: [] })).toMatchObject({
      step: "queue_team",
      canChooseQueueTeam: true,
    })
    const match = { queueTeamId: "yellow" }
    expect(await reading({ events: [], match })).toMatchObject({
      step: "leaving",
      rotation: { teamId: "yellow" },
      canChooseQueueTeam: true,
    })
  })

  it("knows who stays after a correction to a draw that came during the reading", async () => {
    const { finished } = await reading({
      events: [],
      corrected: { advancingTeamId: "yellow" },
    })
    expect(finished).toMatchObject([
      { winnerId: null, stayingTeamId: "yellow" },
    ])
  })

  it("a rotation that was applied is not to do again, whatever the score", async () => {
    const moves = [{ teamId: "red", playerInId: "bia", playerOutId: "duda" }]
    for (const events of [[], undefined]) {
      expect(await reading({ moves, events })).toMatchObject({
        step: "ready",
        rotation: { status: "nothing_to_do" },
        canChooseQueueTeam: false,
      })
    }
  })
})
