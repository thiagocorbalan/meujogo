import type { GoalEvent, MatchEvent, TeamStanding } from "@meujogo/engines"
import { describe, expect, it } from "vitest"
import { NotFoundError } from "../../../kernel/domain-error.js"
import type { MatchSummary } from "../domain/match.js"
import { SessionNotClosedError } from "../domain/session-errors.js"
import type { Session } from "../domain/session.js"
import { GetDayRanking, type DayRankingView } from "./get-day-ranking.js"
import type { RosterPlayer } from "./ports/attendance-roster.js"
import type { SessionStay } from "./ports/day-ranking-reader.js"

const REF = { groupId: "racha", sessionId: "tonight" }

const matchOf = (number: number, teamAId: string, teamBId: string) =>
  ({
    ...{ id: `m${String(number)}`, number, status: "finished" },
    ...{ teamAId, teamBId, advancingTeamId: null, queueTeamId: null },
    ...{ startedAt: new Date(0), endedAt: new Date(600_000) },
  }) satisfies MatchSummary

const stay = (
  matchId: string,
  teamId: string,
  playerId: string,
  change: Partial<SessionStay> = {}
): SessionStay => ({
  ...{ matchId, teamId, playerId, role: "outfield" },
  ...{ enteredAtS: 0, leftAtS: 600 },
  ...change,
})

let lastEvent = 0
const recorded = (teamId: string, playerId: string) => ({
  ...{ clientEventId: `event-${String(++lastEvent)}`, minuteS: 100 },
  ...{ teamId, playerId, isVoided: false },
})

const goal = (
  teamId: string,
  playerId: string,
  change: Partial<GoalEvent> = {}
): MatchEvent => ({
  ...recorded(teamId, playerId),
  ...{ type: "goal", isPenalty: false, relatedPlayerId: null },
  ...change,
})

const ownGoal = (teamId: string, playerId: string): MatchEvent => ({
  ...recorded(teamId, playerId),
  ...{ type: "own_goal", relatedPlayerId: null },
})

/**
 * A 2-1 B, A 1-1 C and B 0-5 C: C is the champion on goal difference.
 * Gil, a guest, enters for Ana in the second one, and Kai is the goalkeeper of A in the first.
 */
const MATCHES = [
  matchOf(1, "A", "B"),
  matchOf(2, "A", "C"),
  matchOf(3, "B", "C"),
]

const STAYS = [
  ...[stay("m1", "A", "ana"), stay("m1", "A", "bia")],
  stay("m1", "A", "kai", { role: "goalkeeper" }),
  ...[stay("m1", "B", "caio"), stay("m1", "B", "duda")],
  ...[stay("m2", "A", "ana", { leftAtS: 300 }), stay("m2", "A", "bia")],
  stay("m2", "A", "gil", { enteredAtS: 300 }),
  ...[stay("m2", "C", "edu"), stay("m2", "C", "fabi")],
  ...[stay("m3", "B", "caio"), stay("m3", "B", "duda")],
  ...[stay("m3", "C", "edu"), stay("m3", "C", "fabi"), stay("m3", "C", "rui")],
]

const EVENTS = new Map<string, MatchEvent[]>([
  [
    "m1",
    [
      goal("A", "ana", { relatedPlayerId: "bia" }),
      goal("A", "ana", { isPenalty: true }),
      goal("B", "caio", { relatedPlayerId: "duda" }),
      {
        ...recorded("B", "duda"),
        ...{ type: "missed_penalty", result: "saved", relatedPlayerId: "kai" },
      },
    ],
  ],
  [
    "m2",
    [
      goal("A", "bia", { relatedPlayerId: "gil" }),
      goal("C", "fabi", { relatedPlayerId: "edu" }),
    ],
  ],
  [
    "m3",
    [
      goal("C", "fabi"),
      goal("C", "rui", { relatedPlayerId: "fabi" }),
      ...[ownGoal("B", "duda"), ownGoal("B", "duda"), ownGoal("B", "caio")],
    ],
  ],
])

const PLAYERS = [
  ...["ana", "bia", "caio", "duda", "edu", "fabi", "gil", "hugo", "kai", "rui"],
].map((id): RosterPlayer => ({
  ...{ id, userId: null, name: id, nickname: null, avatarKey: null },
  ...{ type: id === "gil" ? "guest" : "regular", elo: 1200 },
  ...{ position: "outfield", registration: "active", answer: "confirmed" },
  ...{ teamId: null, queuePosition: null },
}))

const standingOf = (teamId: string, isChampion: boolean): TeamStanding => ({
  ...{ teamId, position: isChampion ? 1 : 2, points: 0, matches: 0 },
  ...{ wins: 0, draws: 0, losses: 0, isChampion },
  ...{ goalsFor: 0, goalsAgainst: 0, goalDifference: 0 },
})

interface Night {
  readonly session?: Pick<Session, "status"> | null
  readonly champions?: readonly string[]
  readonly events?: ReadonlyMap<string, readonly MatchEvent[]>
}

function rankingOf({
  session = { status: "closed" },
  champions = ["C"],
  events = EVENTS,
}: Night = {}): Promise<DayRankingView> {
  const standings = ["A", "B", "C"]
    .map((id) => standingOf(id, champions.includes(id)))
    .toSorted((one, other) => one.position - other.position)
  return new GetDayRanking(
    { inSnapshot: (work) => work() },
    { find: async () => session as Session | null },
    { findResult: async () => ({ closedAt: new Date(0), elo: [], standings }) },
    { listMatches: async () => MATCHES },
    {
      listSessionStays: async () => STAYS,
      listSessionEvents: async () => events,
    },
    { read: async () => ({ players: PLAYERS, teams: [] }) }
  ).execute(REF)
}

const championsIn = ({ champions }: DayRankingView) =>
  champions.map(({ teamId, players }) => [
    teamId,
    ...players.map(({ id }) => id),
  ])

describe("GetDayRanking", () => {
  it("ranks the scorers by goals, fewer matches and more wins, without the own goals (RN-104)", async () => {
    const { scorers } = await rankingOf()

    expect(
      scorers.map(
        ({ player, position, goals, penaltyGoals, matches, wins }) => [
          ...[player.id, position, goals, penaltyGoals, matches, wins],
        ]
      )
    ).toEqual([
      ["ana", 1, 2, 1, 2, 1],
      ["fabi", 1, 2, 0, 2, 1],
      ["rui", 3, 1, 0, 1, 1],
      ["bia", 4, 1, 0, 2, 1],
      ["caio", 5, 1, 0, 2, 0],
    ])
  })

  it("ranks the assists with the same tiebreak, with the guest (RN-224)", async () => {
    const { assists } = await rankingOf()

    expect(
      assists.map(({ player, position, assists, matches, wins }) => [
        ...[player.id, position, assists, matches, wins],
      ])
    ).toEqual([
      ["gil", 1, 1, 1, 0],
      ["bia", 2, 1, 2, 1],
      ["edu", 2, 1, 2, 1],
      ["fabi", 2, 1, 2, 1],
      ["duda", 5, 1, 2, 0],
    ])
  })

  it("lists the penalties and the own goals, the most first", async () => {
    const { penalties, ownGoals } = await rankingOf()

    expect(
      penalties.map(({ player, taken, scored, saved }) => [
        ...[player.id, taken, scored, saved],
      ])
    ).toEqual([
      ["ana", 1, 1, 0],
      ["duda", 1, 0, 0],
      ["kai", 0, 0, 1],
    ])
    expect(
      ownGoals.map(({ player, ownGoals }) => [player.id, ownGoals])
    ).toEqual([
      ["duda", 2],
      ["caio", 1],
    ])
  })

  it("has empty lists for a night without events", async () => {
    await expect(rankingOf({ events: new Map() })).resolves.toMatchObject({
      ...{ scorers: [], assists: [], penalties: [], ownGoals: [] },
    })
  })

  it("names everyone who played for the champion in at least one match (RN-103)", async () => {
    expect(championsIn(await rankingOf())).toEqual([
      ["C", "edu", "fabi", "rui"],
    ])
  })

  it("keeps the champions that were saved, whatever the events say (RN-102)", async () => {
    expect(championsIn(await rankingOf({ champions: ["A", "B"] }))).toEqual([
      ["A", "ana", "bia", "gil", "kai"],
      ["B", "caio", "duda"],
    ])
  })

  it.each([
    ...(["preparing", "drawn", "in_progress", "canceled", "voided"] as const),
  ])("refuses a session that is %s", async (status) => {
    await expect(rankingOf({ session: { status } })).rejects.toThrow(
      SessionNotClosedError
    )
  })

  it("finds no session that is not of the group", async () => {
    await expect(rankingOf({ session: null })).rejects.toThrow(NotFoundError)
  })
})
