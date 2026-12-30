import { describe, expect, it } from "vitest"
import { countPlannedMatches } from "./planned-matches.js"

function planned(
  sessionDurationMin: number,
  matchDurationMin: number,
  changeoverMin: number,
  changeoverEnabled: boolean
) {
  return countPlannedMatches({
    sessionDurationMin,
    matchDurationMin,
    changeoverMin,
    changeoverEnabled,
  })
}

describe("countPlannedMatches (CALC-01, RN-031)", () => {
  it.each([
    [60, 10, 2, false, 6],
    [60, 10, 2, true, 5],
    [60, 10, 0, true, 6],
    [90, 7, 1, true, 11],
    [59, 10, 0, false, 5],
  ])(
    "%i min with matches of %i and a changeover of %i (on: %s) gives %i",
    (session, match, changeover, isOn, expected) => {
      expect(planned(session, match, changeover, isOn)).toBe(expected)
    }
  )

  it("is never less than one", () => {
    expect(planned(20, 60, 0, false)).toBe(1)
    expect(planned(60, 60, 10, true)).toBe(1)
  })
})
