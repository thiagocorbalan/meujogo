import { describe, expect, it } from "vitest"
import { DEFAULT_DRAW_WEIGHTS, imbalanceCost } from "./imbalance-cost.ts"
import { player } from "./testing/players.ts"
import type { DrawPlayer, DrawWeights } from "./types.ts"

const NO_WEIGHTS: DrawWeights = {
  elo: 0,
  skill: 0,
  pace: 0,
  goals: 0,
  position: 0,
}

// Mean ELO 1250 and 1200, skill 5 and 3, pace 3 and 6, goals 1.5 and 0.25.
// Two of each of defense and attack: the ideal is 1 a team, the first has 2 + 0.
const twoTeams: DrawPlayer[][] = [
  [
    player("a", {
      elo: 1300,
      skill: "high",
      pace: "slow",
      fieldPosition: "defense",
      goalsPerMatch: 1,
    }),
    player("b", {
      elo: 1200,
      skill: "medium",
      pace: "medium",
      fieldPosition: "defense",
      goalsPerMatch: 0.5,
    }),
  ],
  [
    player("c", {
      elo: 1250,
      skill: "low",
      pace: "fast",
      fieldPosition: "attack",
      goalsPerMatch: 0.25,
    }),
    player("d", {
      elo: 1150,
      skill: "medium",
      pace: "fast",
      fieldPosition: "attack",
    }),
  ],
]

// One defense among three teams: the ideal is 1/3, so 2/3 + 1/3 + 1/3 away,
// and midfield mirrors it with an ideal of 2/3.
const threeTeams: DrawPlayer[][] = [
  [player("a", { elo: 1500, fieldPosition: "defense", goalsPerMatch: 2 })],
  [player("b", { elo: 1200, skill: "high", goalsPerMatch: 0.5 })],
  [player("c", { elo: 1400, skill: "low", pace: "fast" })],
]

// Mean ELO 1300 and 1200, skill 2.5 and 2, pace 1.5 and 3, goals 0.5 and 0.2.
// The teams average 1.5 players, which multiplies the last three. Two of three
// are defense: the ideal is 4/3 and 2/3, so 2/3 + 2/3 away, and attack mirrors it.
const unevenTeams: DrawPlayer[][] = [
  [
    player("a", {
      elo: 1400,
      skill: "high",
      pace: "slow",
      fieldPosition: "defense",
      goalsPerMatch: 1,
    }),
    player("b", { elo: 1200, fieldPosition: "defense" }),
  ],
  [
    player("c", {
      elo: 1200,
      pace: "fast",
      fieldPosition: "attack",
      goalsPerMatch: 0.2,
    }),
  ],
]

describe("imbalanceCost", () => {
  it("CALC-10: adds up every part for 2 teams", () => {
    expect(imbalanceCost(twoTeams)).toBeCloseTo(0.5 + 2 + 3 + 1.25 + 4, 12)
  })

  it("CALC-10: takes the widest gap among 3 teams", () => {
    expect(imbalanceCost(threeTeams)).toBeCloseTo(3 + 2 + 1 + 2 + 8 / 3, 12)
  })

  it.each([
    { part: "elo", two: 0.5, three: 3 },
    { part: "skill", two: 2, three: 2 },
    { part: "pace", two: 3, three: 1 },
    { part: "goals", two: 1.25, three: 2 },
    { part: "position", two: 4, three: 8 / 3 },
  ])("CALC-10: the $part part stands alone", ({ part, two, three }) => {
    const weights = { ...NO_WEIGHTS, [part]: 1 }

    expect(imbalanceCost(twoTeams, weights)).toBeCloseTo(two, 12)
    expect(imbalanceCost(threeTeams, weights)).toBeCloseTo(three, 12)
    expect(imbalanceCost(twoTeams, { ...NO_WEIGHTS, [part]: 3 })).toBeCloseTo(
      3 * two,
      12
    )
  })

  it.each([
    { part: "elo", cost: 1 },
    { part: "skill", cost: 0.75 },
    { part: "pace", cost: 2.25 },
    { part: "goals", cost: 0.45 },
    { part: "position", cost: 8 / 3 },
  ])(
    "CALC-10: with 1 player more in a team, the $part part compares averages",
    ({ part, cost }) => {
      expect(
        imbalanceCost(unevenTeams, { ...NO_WEIGHTS, [part]: 1 })
      ).toBeCloseTo(cost, 12)
    }
  )

  it("CALC-10: with 1 player more in a team, adds up every part", () => {
    expect(imbalanceCost(unevenTeams)).toBeCloseTo(
      1 + 0.75 + 2.25 + 0.45 + 8 / 3,
      12
    )
  })

  it("CALC-10: 5 against 4 equal players costs nothing", () => {
    const players = Array.from({ length: 9 }, (_, index) =>
      player(String(index), { goalsPerMatch: 0.3 })
    )

    expect(imbalanceCost([players.slice(0, 5), players.slice(5)])).toBeCloseTo(
      0,
      12
    )
  })

  it("CALC-10: weights of 0 cost 0", () => {
    expect(imbalanceCost(twoTeams, NO_WEIGHTS)).toBe(0)
  })

  it("CALC-10: every default weight is 1", () => {
    expect(DEFAULT_DRAW_WEIGHTS).toEqual({
      elo: 1,
      skill: 1,
      pace: 1,
      goals: 1,
      position: 1,
    })
  })

  it("CALC-10: rejects a single team, an empty one and sizes more than 1 apart", () => {
    expect(() => imbalanceCost([])).toThrow(RangeError)
    expect(() => imbalanceCost([[player("a")]])).toThrow(RangeError)
    expect(() => imbalanceCost([[], []])).toThrow(RangeError)
    expect(() => imbalanceCost([[player("a")], []])).toThrow(RangeError)
    expect(() =>
      imbalanceCost([[player("a"), player("b"), player("c")], [player("d")]])
    ).toThrow(RangeError)
  })

  it("CALC-10: rejects the same player in two teams", () => {
    expect(() => imbalanceCost([[player("a")], [player("a")]])).toThrow(
      RangeError
    )
  })

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])(
    "CALC-10: rejects a weight of %d",
    (elo) => {
      expect(() =>
        imbalanceCost(threeTeams, { ...DEFAULT_DRAW_WEIGHTS, elo })
      ).toThrow(RangeError)
    }
  )
})
