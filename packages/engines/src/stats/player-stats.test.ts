import { describe, expect, it } from "vitest"
import {
  goal,
  goalkeeperChange,
  missedPenalty,
  ownGoal,
  stay,
} from "../match/testing/states.ts"
import type { MatchEvent } from "../match/types.ts"
import { rankScorers } from "../standings/rank-scorers.ts"
import { playerStats } from "./player-stats.ts"
import { matchOf } from "./testing/matches.ts"
import type { PlayedMatch, PlayerStats } from "./types.ts"

function statsOf(
  playerId: string,
  ...matches: readonly PlayedMatch[]
): PlayerStats | undefined {
  return playerStats({ matches }).find((stats) => stats.playerId === playerId)
}

const DUEL = [stay("ana", "A"), stay("caio", "B")]

const duelWith = (...events: readonly MatchEvent[]) =>
  matchOf("m1", "A 1-0 B", { stays: DUEL, events })

describe("playerStats: matches and results", () => {
  it("RN-120: adds up a win, a draw and a loss, worth 3, 1 and 0 points", () => {
    const night = [
      matchOf("m1", "A 2-1 B", { stays: DUEL }),
      matchOf("m2", "B 1-1 A", { stays: DUEL }),
      matchOf("m3", "B 3-0 A", { stays: DUEL }),
      matchOf("m4", "A 1-0 B", { stays: DUEL }),
    ]

    expect(statsOf("ana", ...night)).toMatchObject({
      ...{ matches: 4, wins: 2, draws: 1, losses: 1, points: 7 },
    })
    expect(statsOf("caio", ...night)).toMatchObject({
      ...{ matches: 4, wins: 1, draws: 1, losses: 2, points: 4 },
    })
  })

  it("RN-121: who left and came back has one match", () => {
    const match = matchOf("m1", "A 1-0 B", {
      stays: [
        stay("ana", "A", { leftAtS: 100 }),
        stay("ana", "A", { enteredAtS: 250 }),
      ],
    })

    expect(statsOf("ana", match)).toMatchObject({
      ...{ matches: 1, wins: 1, points: 3, playedS: 450 },
    })
  })

  it("RN-121: who played for both teams has the result of the first one", () => {
    const match = matchOf("m1", "A 1-0 B", {
      stays: [
        stay("ana", "B", { enteredAtS: 200 }),
        stay("ana", "A", { leftAtS: 200 }),
      ],
    })

    expect(statsOf("ana", match)).toMatchObject({
      ...{ matches: 1, wins: 1, losses: 0, playedS: 600 },
    })
  })

  it("RN-121: of two teams at the same second, the first one is the one recorded first", () => {
    const match = matchOf("m1", "A 1-0 B", {
      stays: [
        stay("ana", "B", { enteredAtS: 60, leftAtS: 60 }),
        stay("ana", "A", { enteredAtS: 60 }),
      ],
    })

    expect(statsOf("ana", match)).toMatchObject({ wins: 0, losses: 1 })
  })

  it("RN-116: the goalkeeper of a side has the result of the team on it in each match", () => {
    const inGoalOf = (teamId: string) => [
      stay("kai", teamId, { role: "goalkeeper" }),
    ]

    expect(
      statsOf(
        "kai",
        matchOf("m1", "A 2-0 B", { stays: inGoalOf("A") }),
        matchOf("m2", "C 0-1 A", { stays: inGoalOf("C") }),
        matchOf("m3", "B 1-1 C", { stays: inGoalOf("B") })
      )
    ).toMatchObject({ matches: 3, wins: 1, draws: 1, losses: 1, points: 4 })
  })

  it("lists by id only who was on the field", () => {
    const stays = [stay("caio", "B"), stay("ana", "A")]
    // Chosen between matches, for the one that comes next.
    const events = [
      goalkeeperChange({
        ...{ minuteS: null, isBetweenMatches: true },
        ...{ playerId: "kim", relatedPlayerId: "kaua" },
        replacementPlayerId: "gil",
      }),
    ]
    const matches = [matchOf("m1", "A 0-0 B", { stays, events })]

    expect(playerStats({ matches }).map(({ playerId }) => playerId)).toEqual([
      "ana",
      "caio",
    ])
    expect(playerStats({ matches: [] })).toEqual([])
  })
})

describe("playerStats: time on the field", () => {
  it("RN-120: an open stay goes until the end of the match", () => {
    const match = matchOf("m1", "A 0-0 B", {
      stays: [
        stay("ana", "A", { leftAtS: 100 }),
        stay("gil", "A", { enteredAtS: 100 }),
      ],
      playedS: 480,
    })

    expect(statsOf("ana", match)?.playedS).toBe(100)
    expect(statsOf("gil", match)?.playedS).toBe(380)
  })

  it("does not take time from who entered after the last second played", () => {
    const match = matchOf("m1", "A 0-0 B", {
      stays: [stay("ana", "A", { enteredAtS: 605 })],
    })

    expect(statsOf("ana", match)).toMatchObject({ matches: 1, playedS: 0 })
  })
})

describe("playerStats: goals, assists and penalties", () => {
  it("CALC-08: a penalty is a goal, and an own goal is not", () => {
    expect(
      statsOf(
        "ana",
        duelWith(goal(), goal({ isPenalty: true, minuteS: null }), ownGoal())
      )
    ).toMatchObject({
      ...{ goals: 2, penaltyGoals: 1, ownGoals: 1 },
      ...{ penaltiesTaken: 1, penaltiesScored: 1 },
    })
  })

  it("RN-120: a missed penalty was taken and not scored", () => {
    expect(
      statsOf(
        "ana",
        duelWith(
          goal({ isPenalty: true }),
          missedPenalty({ result: "saved", relatedPlayerId: "caio" }),
          missedPenalty({ result: "off_target" })
        )
      )
    ).toMatchObject({ goals: 1, penaltiesTaken: 3, penaltiesScored: 1 })
  })

  it("RN-120: the assist goes to who gave the pass", () => {
    const match = matchOf("m1", "A 1-0 B", {
      stays: [...DUEL, stay("bia", "A")],
      events: [goal({ relatedPlayerId: "bia" }), goal()],
    })

    expect(statsOf("bia", match)).toMatchObject({ assists: 1, goals: 0 })
    expect(statsOf("ana", match)).toMatchObject({ assists: 0, goals: 2 })
  })

  it("RN-003: a voided event counts for nobody", () => {
    const isVoided = true
    const voided = [
      goal({ isVoided, isPenalty: true, relatedPlayerId: "caio" }),
      ownGoal({ isVoided }),
      missedPenalty({ isVoided, result: "saved", relatedPlayerId: "caio" }),
    ]

    expect(playerStats({ matches: [duelWith(...voided)] })).toEqual(
      playerStats({ matches: [duelWith()] })
    )
  })
})

/** Ana, Bia and Gil against Caio and Duda, with Kai and Keo in the goals, in two nights. */
const NIGHTS = [
  matchOf("m1", "A 3-2 B", {
    stays: [
      stay("kai", "A", { role: "goalkeeper" }),
      stay("ana", "A"),
      stay("bia", "A", { leftAtS: 300 }),
      stay("keo", "B", { role: "goalkeeper" }),
      stay("caio", "B"),
      stay("duda", "B"),
      stay("gil", "A", { enteredAtS: 300 }),
    ],
    events: [
      goal({ playerId: "ana", relatedPlayerId: "bia", minuteS: 60 }),
      goal({
        ...{ teamId: "B", playerId: "caio", relatedPlayerId: "duda" },
        minuteS: 120,
      }),
      ownGoal({ teamId: "B", playerId: "duda", minuteS: 200 }),
      missedPenalty({
        ...{ playerId: "ana", result: "saved", relatedPlayerId: "keo" },
        minuteS: 250,
      }),
      goal({ teamId: "B", playerId: "caio", isPenalty: true, minuteS: 400 }),
      goal({ playerId: "gil", relatedPlayerId: "ana", minuteS: 500 }),
      goal({ teamId: "B", playerId: "caio", isVoided: true, minuteS: 550 }),
    ],
  }),
  matchOf("m2", "B 1-1 A", {
    playedS: 480,
    stays: [
      stay("kai", "A", { role: "goalkeeper" }),
      stay("ana", "A"),
      stay("bia", "A"),
      stay("keo", "B", { role: "goalkeeper" }),
      stay("caio", "B"),
      stay("duda", "B"),
    ],
    events: [
      goal({ teamId: "B", playerId: "caio", minuteS: null }),
      goal({ playerId: "ana", isPenalty: true, minuteS: 100 }),
      missedPenalty({ teamId: "B", playerId: "duda", minuteS: 450 }),
    ],
  }),
]

describe("playerStats: two nights added up by hand", () => {
  it("RN-120: has every number of who played in the line", () => {
    expect(statsOf("ana", ...NIGHTS)).toEqual({
      playerId: "ana",
      ...{ matches: 2, wins: 1, draws: 1, losses: 0, points: 4 },
      ...{ goals: 2, penaltyGoals: 1, assists: 1, ownGoals: 0 },
      ...{ penaltiesTaken: 2, penaltiesScored: 1 },
      playedS: 1080,
      ...{ goalkeeperMatches: 0, goalkeeperWins: 0, goalsConceded: 0 },
      ...{ cleanSheets: 0, penaltiesSaved: 0 },
    })
    expect(statsOf("duda", ...NIGHTS)).toEqual({
      playerId: "duda",
      ...{ matches: 2, wins: 0, draws: 1, losses: 1, points: 1 },
      ...{ goals: 0, penaltyGoals: 0, assists: 1, ownGoals: 1 },
      ...{ penaltiesTaken: 1, penaltiesScored: 0 },
      playedS: 1080,
      ...{ goalkeeperMatches: 0, goalkeeperWins: 0, goalsConceded: 0 },
      ...{ cleanSheets: 0, penaltiesSaved: 0 },
    })
    expect(statsOf("bia", ...NIGHTS)).toMatchObject({
      ...{ matches: 2, wins: 1, draws: 1, assists: 1, playedS: 780 },
    })
    expect(statsOf("gil", ...NIGHTS)).toMatchObject({
      ...{ matches: 1, wins: 1, points: 3, goals: 1, playedS: 300 },
    })
  })

  it("RN-116 RN-225: has every number of who played in the goal", () => {
    const noEvents = {
      ...{ goals: 0, penaltyGoals: 0, assists: 0, ownGoals: 0 },
      ...{ penaltiesTaken: 0, penaltiesScored: 0 },
    }

    expect(statsOf("kai", ...NIGHTS)).toEqual({
      playerId: "kai",
      ...{ matches: 2, wins: 1, draws: 1, losses: 0, points: 4 },
      ...noEvents,
      playedS: 1080,
      ...{ goalkeeperMatches: 2, goalkeeperWins: 1, goalsConceded: 3 },
      ...{ cleanSheets: 0, penaltiesSaved: 0 },
    })
    expect(statsOf("keo", ...NIGHTS)).toEqual({
      playerId: "keo",
      ...{ matches: 2, wins: 0, draws: 1, losses: 1, points: 1 },
      ...noEvents,
      playedS: 1080,
      ...{ goalkeeperMatches: 2, goalkeeperWins: 0, goalsConceded: 4 },
      ...{ cleanSheets: 0, penaltiesSaved: 1 },
    })
  })

  it("RN-104: has the goals, matches and wins of the ranking of scorers", () => {
    const ranking = rankScorers({
      matches: NIGHTS,
      participations: NIGHTS.flatMap(({ id, stays }) =>
        stays.map((one) => ({ ...one, matchId: id }))
      ),
      goals: NIGHTS.flatMap(({ events }) =>
        events
          .filter(({ type }) => type === "goal" || type === "own_goal")
          .map(({ playerId, type, isVoided }) => ({
            ...{ playerId, isVoided },
            isOwnGoal: type === "own_goal",
          }))
      ),
    })

    expect(ranking.map(({ playerId }) => playerId)).toEqual([
      "caio",
      "ana",
      "gil",
    ])
    for (const { playerId, goals, matches, wins } of ranking) {
      expect(statsOf(playerId, ...NIGHTS)).toMatchObject({
        ...{ goals, matches, wins },
      })
    }
  })
})
