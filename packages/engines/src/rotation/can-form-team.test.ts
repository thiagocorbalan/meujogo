import { describe, expect, it } from "vitest"
import { canFormTeam } from "./can-form-team.ts"

const READY = {
  queuedPlayers: 5,
  playersPerTeam: 5,
  teamCount: 2,
  maxTeams: 3,
}

describe("canFormTeam", () => {
  it.each([
    { queuedPlayers: 0, expected: false },
    { queuedPlayers: 4, expected: false },
    { queuedPlayers: 5, expected: true },
    { queuedPlayers: 6, expected: true },
  ])(
    "RN-047: $queuedPlayers in the queue for a team of 5 gives $expected",
    ({ queuedPlayers, expected }) => {
      expect(canFormTeam({ ...READY, queuedPlayers })).toBe(expected)
    }
  )

  it("RN-047: the session keeps to its maximum of teams", () => {
    expect(canFormTeam({ ...READY, teamCount: 3 })).toBe(false)
    expect(canFormTeam({ ...READY, teamCount: 4 })).toBe(false)
  })

  it.each([
    { queuedPlayers: -1 },
    { playersPerTeam: 0 },
    { teamCount: 1 },
    { maxTeams: 1 },
    { queuedPlayers: 4.5 },
  ])("rejects %o", (invalid) => {
    expect(() => canFormTeam({ ...READY, ...invalid })).toThrow(RangeError)
  })
})
