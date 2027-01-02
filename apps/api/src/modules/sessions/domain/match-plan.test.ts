import { describe, expect, it } from "vitest"
import { matchDurationOf, planMatches, requireTeamsFor } from "./match-plan.js"
import { SingleMatchNeedsTwoTeamsError } from "./session-errors.js"

const configOf = (sessionDurationMin: number) => ({
  sessionDurationMin,
  matchDurationMin: 10,
  changeoverEnabled: true,
  changeoverMin: 2,
})

describe("planMatches (RN-241, CALC-01)", () => {
  it.each([
    [20, 1],
    [60, 5],
    [300, 25],
  ])("fits short matches in a game of %i min: %i", (duration, expected) => {
    expect(planMatches("short", configOf(duration))).toEqual({
      matchFormat: "short",
      plannedMatches: expected,
    })
  })

  it.each([20, 60, 300])(
    "has one match in a game of %i min with a single one",
    (duration) => {
      expect(planMatches("single", configOf(duration))).toEqual({
        matchFormat: "single",
        plannedMatches: 1,
      })
    }
  )
})

describe("matchDurationOf (RN-241)", () => {
  it.each([
    ["short", 20, 10],
    ["short", 300, 10],
    ["single", 20, 20],
    ["single", 300, 300],
  ] as const)(
    "is, for %s in a game of %i min, %i",
    (matchFormat, game, min) => {
      expect(matchDurationOf({ matchFormat, config: configOf(game) })).toBe(min)
    }
  )
})

describe("requireTeamsFor (RN-241)", () => {
  it.each([1, 3, 6])("refuses a single match with %i teams", (teamCount) => {
    expect(() => {
      requireTeamsFor("single", teamCount)
    }).toThrow(SingleMatchNeedsTwoTeamsError)
  })

  it.each([
    ["single", 2],
    ["short", 2],
    ["short", 3],
  ] as const)("accepts %s with %i teams", (matchFormat, teamCount) => {
    expect(() => {
      requireTeamsFor(matchFormat, teamCount)
    }).not.toThrow()
  })
})
