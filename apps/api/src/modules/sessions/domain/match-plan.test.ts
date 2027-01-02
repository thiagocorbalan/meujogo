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
  it("fits as many short matches as the game has time for", () => {
    expect(planMatches("short", configOf(60))).toEqual({
      matchFormat: "short",
      plannedMatches: 5,
    })
  })

  it("has one single match, however long the game is", () => {
    expect(planMatches("single", configOf(300))).toEqual({
      matchFormat: "single",
      plannedMatches: 1,
    })
  })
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
