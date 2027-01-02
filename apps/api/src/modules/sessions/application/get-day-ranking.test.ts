import type {
  ClockPause,
  EloChange,
  GoalEvent,
  MatchEvent,
  TeamStanding,
} from "@meujogo/engines"
import { describe, expect, it } from "vitest"
import { NotFoundError } from "../../../kernel/domain-error.js"
import type { MatchSummary } from "../domain/match.js"
import { SessionNotClosedError } from "../domain/session-errors.js"
import type { Session, SessionConfig } from "../domain/session.js"
import { GetDayRanking, type DayRankingView } from "./get-day-ranking.js"
import type { RosterPlayer } from "./ports/attendance-roster.js"
import type { RecordedNight, SessionStay } from "./ports/day-ranking-reader.js"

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
  readonly goalkeeperMode?: SessionConfig["goalkeeperMode"]
  readonly elo?: readonly EloChange[]
  readonly matches?: readonly MatchSummary[]
  readonly stays?: readonly SessionStay[]
  readonly pauses?: ReadonlyMap<string, readonly ClockPause[]>
  readonly champions?: readonly string[]
  readonly events?: ReadonlyMap<string, readonly MatchEvent[]>
  readonly previousNights?: readonly RecordedNight[]
  /** In the order of the names. */
  readonly players?: readonly RosterPlayer[]
}

function rankingOf({
  session = { status: "closed" },
  goalkeeperMode = "per_team",
  champions = ["C"],
  elo = [],
  matches = MATCHES,
  stays = STAYS,
  pauses = new Map(),
  events = EVENTS,
  previousNights = [],
  players = PLAYERS,
}: Night = {}): Promise<DayRankingView> {
  const standings = ["A", "B", "C"]
    .map((id) => standingOf(id, champions.includes(id)))
    .toSorted((one, other) => one.position - other.position)
  return new GetDayRanking(
    { inSnapshot: (work) => work() },
    {
      find: async () =>
        session && ({ ...session, config: { goalkeeperMode } } as Session),
    },
    { findResult: async () => ({ closedAt: new Date(0), elo, standings }) },
    { listMatches: async () => [...matches] },
    {
      listSessionStays: async () => [...stays],
      listSessionPauses: async () => pauses,
      listSessionEvents: async () => events,
      listPreviousNights: async () => [...previousNights],
    },
    { read: async () => ({ players, teams: [] }) },
    { findPhotoKey: async () => "photo.webp" }
  ).execute(REF)
}

const championsIn = ({ champions }: DayRankingView) =>
  champions.map(({ teamId, players }) => [
    teamId,
    ...players.map(({ id }) => id),
  ])

/** `top_scorer: ana 2, fabi 2`, one line for each title. */
const titlesIn = ({ titles }: DayRankingView) =>
  titles.map(
    ({ type, winners }) =>
      `${type}: ${winners.map(({ player, value }) => `${player.id} ${String(value)}`).join(", ")}`
  )

const gain = (playerId: string, delta: number): EloChange => ({
  ...{ playerId, before: 1200, delta, after: 1200 + delta },
})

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

it("has the photo of the champion (RN-242)", async () => {
  expect((await rankingOf()).championPhotoKey).toBe("photo.webp")
})

describe("GetDayRanking: the titles", () => {
  it("gives the titles of the night, with the number of each winner (RN-222 to RN-227)", async () => {
    const elo = [gain("ana", -5), gain("edu", 12), gain("fabi", 12)]

    expect(titlesIn(await rankingOf({ elo }))).toEqual([
      "night_champion: edu 1, fabi 1, rui 1",
      "top_scorer: ana 2, fabi 2",
      "top_assister: gil 1",
      "best_goalkeeper: kai 1",
      "rising_elo: fabi 12",
    ])
  })

  it("agrees with the first of the lists of scorers and assists (RN-223, RN-224)", async () => {
    const ranking = await rankingOf()
    const firstOf = (key: "scorers" | "assists") =>
      ranking[key].flatMap(({ player, position }) =>
        position === 1 ? [player.id] : []
      )
    const winnersOf = (title: string) =>
      ranking.titles
        .find(({ type }) => type === title)
        ?.winners.map(({ player }) => player.id)

    expect(winnersOf("top_scorer")).toEqual(firstOf("scorers"))
    expect(winnersOf("top_assister")).toEqual(firstOf("assists"))
  })

  it("counts the nights before this one for who did not lose, guests too (RN-226)", async () => {
    // A 1-0 B in the last one, and an assist of who has no stay in it.
    const last: RecordedNight = {
      matches: [matchOf(9, "A", "B")],
      stays: [
        ...[stay("m9", "A", "gil"), stay("m9", "A", "rui")],
        stay("m9", "B", "edu"),
      ],
      pauses: new Map(),
      events: new Map([
        ["m9", [goal("A", "gil", { relatedPlayerId: "hugo" })]],
      ]),
    }
    const before = {
      ...last,
      matches: [matchOf(8, "A", "B")],
      stays: [stay("m8", "A", "rui"), stay("m8", "B", "gil")],
      events: new Map([["m8", [goal("A", "rui")]]]),
    }

    expect(
      titlesIn(await rankingOf({ previousNights: [last, before] }))
    ).toContain("unbeaten: gil 2, rui 3")
  })

  it("orders who shares a title by name, and not by id", async () => {
    const events = new Map([["m1", [goal("A", "ana"), goal("B", "caio")]]])
    const matches = [matchOf(1, "A", "B")]
    const stays = [stay("m1", "A", "ana"), stay("m1", "B", "caio")]
    const players = PLAYERS.toReversed()

    expect(
      titlesIn(await rankingOf({ events, matches, stays, players }))
    ).toContain("top_scorer: caio 1, ana 1")
  })

  it("changes the title when an event is voided, with nothing else to do (RN-003)", async () => {
    const withoutPenalty = new Map(EVENTS)
    withoutPenalty.set(
      "m1",
      (EVENTS.get("m1") ?? []).filter(
        (event) => event.type !== "goal" || !event.isPenalty
      )
    )

    expect(titlesIn(await rankingOf({ events: withoutPenalty }))).toContain(
      "top_scorer: fabi 2"
    )
  })

  it("has no best goalkeeper without a goalkeeper strategy (RN-225)", async () => {
    const { titles } = await rankingOf({ goalkeeperMode: "none" })

    expect(titles.map(({ type }) => type)).not.toContain("best_goalkeeper")
  })

  it("charges a goal after the end to who ended the match in the goal, without the pauses", async () => {
    // Ten minutes by the clock and five of them played.
    const pauses = new Map([
      ["m1", [{ clientEventId: "p1", pausedAt: 100_000, resumedAt: 400_000 }]],
    ])
    const inGoal = { role: "goalkeeper" } as const
    const stays = [
      ...[stay("m1", "A", "ana"), stay("m1", "B", "caio")],
      stay("m1", "A", "kai", { ...inGoal, leftAtS: 200 }),
      stay("m1", "A", "gil", { ...inGoal, enteredAtS: 200, leftAtS: 300 }),
      // Recorded when the clock went back: later than the end of the match.
      stay("m1", "B", "duda", { enteredAtS: 303, leftAtS: 303 }),
    ]
    const events = new Map([
      [
        "m1",
        [
          goal("B", "caio", { minuteS: 150 }),
          goal("B", "caio", { minuteS: 250 }),
          goal("B", "caio", { minuteS: 302 }),
        ],
      ],
    ])

    expect(
      titlesIn(
        await rankingOf({
          ...{ matches: [matchOf(1, "A", "B")], stays, pauses, events },
        })
      )
    ).toContain("best_goalkeeper: kai 1")
  })

  it("ignores the assist of who has no stay in the match", async () => {
    const events = new Map([
      ["m1", [goal("A", "ana", { relatedPlayerId: "hugo" })]],
    ])

    const ranking = await rankingOf({ events })

    expect(ranking.assists).toEqual([])
    expect(titlesIn(ranking)).toContain("top_scorer: ana 1")
    expect(ranking.titles.map(({ type }) => type)).not.toContain("top_assister")
  })
})
