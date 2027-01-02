import { describe, expect, it } from "vitest"
import { pointsRateOf, winRateOf } from "./rates.ts"

describe("winRateOf", () => {
  it("RN-122: does not exist with fewer than 3 matches", () => {
    expect(winRateOf({ matches: 0, wins: 0 })).toBeNull()
    expect(winRateOf({ matches: 2, wins: 2 })).toBeNull()
  })

  it("CALC-09: is the share of wins from the third match on", () => {
    expect(winRateOf({ matches: 3, wins: 0 })).toBe(0)
    expect(winRateOf({ matches: 3, wins: 3 })).toBe(1)
    expect(winRateOf({ matches: 8, wins: 3 })).toBe(0.375)
  })
})

describe("pointsRateOf", () => {
  it("does not exist without a match", () => {
    expect(pointsRateOf({ matches: 0, points: 0 })).toBeNull()
  })

  it("CALC-09: is the share of the points in dispute, also with one match", () => {
    expect(pointsRateOf({ matches: 1, points: 3 })).toBe(1)
    expect(pointsRateOf({ matches: 4, points: 6 })).toBe(0.5)
  })
})
