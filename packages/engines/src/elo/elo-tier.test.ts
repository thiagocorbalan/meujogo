import { describe, expect, it } from "vitest"
import { DEFAULT_TIER_CUTS, eloTier } from "./elo-tier.ts"

describe("eloTier", () => {
  it.each([
    [0, "bronze"],
    [1149, "bronze"],
    [1150, "silver"],
    [1200, "silver"],
    [1249, "silver"],
    [1250, "gold"],
    [1349, "gold"],
    [1350, "diamond"],
    [2000, "diamond"],
  ])("RN-117: %i is %s", (elo, tier) => {
    expect(eloTier(elo)).toBe(tier)
  })

  it.each([
    [1199, "bronze"],
    [1200, "silver"],
    [1300, "gold"],
    [1399, "gold"],
    [1400, "diamond"],
  ])("RN-117: with other cuts, %i is %s", (elo, tier) => {
    expect(eloTier(elo, { silver: 1200, gold: 1300, diamond: 1400 })).toBe(tier)
  })

  it("RN-117: nobody changes the default cuts", () => {
    expect(DEFAULT_TIER_CUTS).toEqual({
      silver: 1150,
      gold: 1250,
      diamond: 1350,
    })
    expect(Object.isFrozen(DEFAULT_TIER_CUTS)).toBe(true)
  })

  it.each([
    ["swapped cuts", 1200, { silver: 1250, gold: 1150, diamond: 1350 }],
    ["the last cut too low", 1200, { silver: 1150, gold: 1250, diamond: 1200 }],
    ["equal cuts", 1200, { silver: 1150, gold: 1150, diamond: 1350 }],
    ["a broken cut", 1200, { silver: 1150, gold: NaN, diamond: 1350 }],
    ["an infinite cut", 1200, { silver: 1150, gold: 1250, diamond: Infinity }],
    ["an ELO that is not a number", NaN, DEFAULT_TIER_CUTS],
    ["an infinite ELO", Infinity, DEFAULT_TIER_CUTS],
  ])("rejects %s", (_, elo, cuts) => {
    expect(() => eloTier(elo, cuts)).toThrow(RangeError)
  })
})
