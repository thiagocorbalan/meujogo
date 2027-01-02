import { describe, expect, it } from "vitest"
import { championPhotoSchema, dayRankingSchema } from "./day-ranking.ts"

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

const PHOTO_URL =
  "https://api.example.com/groups/racha/sessions/1/champion-photo?v=1"

const titles = [
  { type: "night_champion", winners: [{ player, value: 1 }] },
  { type: "best_goalkeeper", winners: [{ player, value: 0 }] },
  { type: "unbeaten", winners: [{ player, value: 2 }] },
]

const ranking = {
  scorers: [scorer],
  assists: [assister],
  penalties: [penalty],
  ownGoals: [{ player, ownGoals: 1 }],
  champions: [champion],
  titles,
  championPhotoUrl: PHOTO_URL,
}

const EMPTY = { scorers: [], assists: [], penalties: [], ownGoals: [] }

describe("dayRankingSchema", () => {
  it("accepts a night with every list, and one without any goal", () => {
    expect(dayRankingSchema.parse(ranking)).toEqual(ranking)

    const quiet = {
      ...{ ...EMPTY, champions: [champion, champion] },
      ...{ titles: [], championPhotoUrl: null },
    }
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
        titles: titles.map(({ type, winners: [{ value }] }) => ({
          ...{ type, winners: [{ player: exposed, value }] },
        })),
        championPhotoUrl: PHOTO_URL,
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
    { titles: [{ type: "night_champion", winners: [] }] },
    { titles: [{ type: "season_champion", winners: [{ player, value: 1 }] }] },
    { titles: [{ type: "top_scorer", winners: [{ player, value: 1.5 }] }] },
    { titles: undefined },
    { championPhotoUrl: undefined },
    { championPhotoUrl: "0123456789abcdef.webp" },
  ])("refuses %j", (change) => {
    expect(dayRankingSchema.safeParse({ ...ranking, ...change }).success).toBe(
      false
    )
  })
})

describe("championPhotoSchema", () => {
  it("has the address and nothing else", () => {
    expect(
      championPhotoSchema.parse({ championPhotoUrl: PHOTO_URL, key: "a.webp" })
    ).toEqual({ championPhotoUrl: PHOTO_URL })
  })
})
