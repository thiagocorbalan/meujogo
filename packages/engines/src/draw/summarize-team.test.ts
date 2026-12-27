import { describe, expect, it } from "vitest"
import { summarizeTeam } from "./summarize-team.ts"
import { player } from "./testing/players.ts"

describe("summarizeTeam", () => {
  it("RN-220: averages ELO, sums goals, skill and pace, and counts positions", () => {
    const team = [
      player("a", {
        elo: 1300,
        skill: "high",
        pace: "slow",
        fieldPosition: "defense",
        goalsPerMatch: 0.5,
      }),
      player("b", {
        elo: 1100,
        skill: "low",
        pace: "fast",
        fieldPosition: "defense",
        goalsPerMatch: 0.25,
      }),
      player("c", { elo: 1260, fieldPosition: "attack", goalsPerMatch: 1 }),
    ]

    expect(summarizeTeam(team)).toEqual({
      averageElo: 1220,
      goalsPerMatch: 1.75,
      positions: { defense: 2, midfield: 0, attack: 1 },
      skill: 6,
      pace: 6,
    })
  })

  it("RN-220: a team emptied by hand sums to 0", () => {
    expect(summarizeTeam([])).toEqual({
      averageElo: 0,
      goalsPerMatch: 0,
      positions: { defense: 0, midfield: 0, attack: 0 },
      skill: 0,
      pace: 0,
    })
  })
})

describe("summarizeTeam with invalid players", () => {
  it.each([
    { elo: Number.NaN },
    { elo: Number.POSITIVE_INFINITY },
    { goalsPerMatch: -0.1 },
    { goalsPerMatch: Number.NaN },
    { skill: "expert" as "high" },
    { fieldPosition: "goalkeeper" as "attack" },
    { pace: "toString" as "fast" },
    { skill: ["high"] as unknown as "high" },
    { pace: ["fast"] as unknown as "fast" },
    { fieldPosition: ["attack"] as unknown as "attack" },
    { id: 7 as unknown as string },
    { id: undefined as unknown as string },
  ])("RN-220: rejects %o", (attributes) => {
    expect(() => summarizeTeam([player("a", attributes)])).toThrow(RangeError)
  })

  it("RN-220: rejects finite values whose sum overflows", () => {
    const elo = Number.MAX_VALUE

    expect(() =>
      summarizeTeam([player("a", { elo }), player("b", { elo })])
    ).toThrow(RangeError)
  })
})
