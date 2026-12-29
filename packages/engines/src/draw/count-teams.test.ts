import { describe, expect, it } from "vitest"
import { countTeams } from "./count-teams.ts"

describe("countTeams", () => {
  it.each([
    { fieldPlayers: 10, playersPerTeam: 5, maxTeams: 4, teamCount: 2 },
    { fieldPlayers: 14, playersPerTeam: 5, maxTeams: 4, teamCount: 2 },
    { fieldPlayers: 15, playersPerTeam: 5, maxTeams: 4, teamCount: 3 },
    { fieldPlayers: 40, playersPerTeam: 5, maxTeams: 4, teamCount: 4 },
  ])(
    "CALC-02 RN-041: $fieldPlayers players, $playersPerTeam a side and at most $maxTeams teams make $teamCount",
    ({ teamCount, ...input }) => {
      expect(countTeams(input)).toEqual({ teamCount, missingPlayers: 0 })
    }
  )

  it.each([
    { fieldPlayers: 0, teamCount: 0, missingPlayers: 10 },
    { fieldPlayers: 4, teamCount: 0, missingPlayers: 6 },
    { fieldPlayers: 9, teamCount: 1, missingPlayers: 1 },
  ])(
    "CALC-02 RN-041: $fieldPlayers players for 5 a side are $missingPlayers short",
    ({ fieldPlayers, ...expected }) => {
      expect(
        countTeams({ fieldPlayers, playersPerTeam: 5, maxTeams: 4 })
      ).toEqual(expected)
    }
  )

  it.each([
    { fieldPlayers: -1 },
    { fieldPlayers: 10.5 },
    { fieldPlayers: Number.NaN },
    { fieldPlayers: Number.POSITIVE_INFINITY },
    { playersPerTeam: 0 },
    { playersPerTeam: 2.5 },
    { maxTeams: 1 },
    { maxTeams: Number.POSITIVE_INFINITY },
  ])("CALC-02: rejects %o", (invalid) => {
    expect(() =>
      countTeams({
        fieldPlayers: 10,
        playersPerTeam: 5,
        maxTeams: 4,
        ...invalid,
      })
    ).toThrow(RangeError)
  })
})
