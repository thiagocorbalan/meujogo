import { describe, expect, it } from "vitest"
import { dayRankingSchema } from "./day-ranking.ts"

const player = {
  id: "3f0c2b1e-8a4d-4c6f-9b7e-000000000002",
  name: "Pedro Souza",
  nickname: null,
  avatarUrl: null,
  position: "outfield",
  type: "regular",
  elo: 1184,
  isMe: false,
}

const scorer = {
  ...{ player, position: 1, goals: 2, penaltyGoals: 1 },
  ...{ matches: 3, wins: 0 },
}
const assister = { player, position: 1, assists: 1, matches: 3, wins: 0 }
const penalty = { player, taken: 0, scored: 0, saved: 1 }
const champion = {
  teamId: "3f0c2b1e-8a4d-4c6f-9b7e-00000000000a",
  players: [player],
}

const ranking = {
  scorers: [scorer],
  assists: [assister],
  penalties: [penalty],
  ownGoals: [{ player, ownGoals: 1 }],
  champions: [champion],
}

const EMPTY = { scorers: [], assists: [], penalties: [], ownGoals: [] }

describe("dayRankingSchema", () => {
  it("accepts a night with every list, and one without any goal", () => {
    expect(dayRankingSchema.parse(ranking)).toEqual(ranking)

    const quiet = { ...EMPTY, champions: [champion, champion] }
    expect(dayRankingSchema.parse(quiet)).toEqual(quiet)
  })

  it("drops the attributes and the e-mail of the players (RN-216)", () => {
    const exposed = {
      ...{ ...player, skill: "high", pace: "fast", fieldPosition: "attack" },
      ...{ userId: "pedro", email: "pedro@example.com" },
    }

    expect(
      dayRankingSchema.parse({
        scorers: [{ ...scorer, player: exposed }],
        assists: [{ ...assister, player: exposed }],
        penalties: [{ ...penalty, player: exposed }],
        ownGoals: [{ player: exposed, ownGoals: 1 }],
        champions: [{ ...champion, players: [exposed] }],
      })
    ).toEqual(ranking)
  })

  it.each([
    { scorers: [{ ...scorer, goals: 0 }] },
    { scorers: [{ ...scorer, position: 0 }] },
    { assists: [{ ...assister, assists: 0 }] },
    { penalties: [{ ...penalty, saved: -1 }] },
    { ownGoals: [{ player, ownGoals: 0 }] },
    { champions: [] },
    { champions: [{ ...champion, teamId: "amarelo" }] },
  ])("refuses %j", (change) => {
    expect(dayRankingSchema.safeParse({ ...ranking, ...change }).success).toBe(
      false
    )
  })
})
