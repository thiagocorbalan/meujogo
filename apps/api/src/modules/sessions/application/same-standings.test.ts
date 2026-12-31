import type { TeamStanding } from "@meujogo/shared"
import { describe, expect, it } from "vitest"
import { isSameStandings } from "./same-standings.js"

const standingOf = (teamId: string): TeamStanding => ({
  ...{ teamId, position: 1, points: 1, matches: 1 },
  ...{ wins: 0, draws: 1, losses: 0 },
  ...{ goalsFor: 0, goalsAgainst: 0, goalDifference: 0 },
})

const [A, B] = [standingOf("a"), standingOf("b")]

describe("isSameStandings", () => {
  it("does not look at what the preview does not show in the line", () => {
    const calculated = [A, B].map((line) => ({ ...line, isChampion: true }))
    expect(isSameStandings(calculated, [A, B])).toBe(true)
  })

  it.each([
    ...["position", "points", "matches", "wins", "draws", "losses"],
    ...["goalsFor", "goalsAgainst", "goalDifference"],
  ])("tells another %s", (field) => {
    expect(isSameStandings([A, B], [A, { ...B, [field]: 7 }])).toBe(false)
  })

  it.each([
    ["another order", [B, A]],
    ["a team less", [A]],
    ["a team more", [A, B, standingOf("c")]],
  ])("tells %s", (_what, seen) => {
    expect(isSameStandings([A, B], seen)).toBe(false)
  })
})
