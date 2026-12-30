import { describe, expect, it } from "vitest"
import { goalkeepersOnField } from "./goalkeepers-on-field.ts"
import type { GoalkeeperAssignment, GoalkeeperSlot } from "./types.ts"

function keeperAt(
  slot: GoalkeeperSlot,
  playerId: string
): GoalkeeperAssignment {
  return { slot, playerId, isImprovised: false }
}

describe("goalkeepersOnField", () => {
  const onSideA = keeperAt({ side: "a" }, "keeper1")
  const onSideB = keeperAt({ side: "b" }, "keeper2")
  const ofRed = keeperAt({ teamId: "red" }, "keeper1")
  const ofGreen = keeperAt({ teamId: "green" }, "keeper3")

  it.each([
    { teamAId: "red", teamBId: "blue" },
    { teamAId: "green", teamBId: "red" },
  ])("RN-050: fixed goalkeepers stay on their side for %o", (match) => {
    expect(
      goalkeepersOnField({
        mode: "fixed",
        assignments: [onSideB, onSideA],
        match,
      })
    ).toEqual({ teamA: onSideA, teamB: onSideB })
  })

  it.each([
    {
      match: { teamAId: "red", teamBId: "green" },
      expected: { teamA: ofRed, teamB: ofGreen },
    },
    {
      match: { teamAId: "green", teamBId: "red" },
      expected: { teamA: ofGreen, teamB: ofRed },
    },
    {
      match: { teamAId: "blue", teamBId: "red" },
      expected: { teamA: null, teamB: ofRed },
    },
  ])(
    "RN-050 RN-053: per_team goalkeepers follow their team for $match",
    ({ match, expected }) => {
      expect(
        goalkeepersOnField({
          mode: "per_team",
          assignments: [ofRed, ofGreen],
          match,
        })
      ).toEqual(expected)
    }
  )

  it("RN-050: none has no goalkeeper on the field", () => {
    expect(
      goalkeepersOnField({
        mode: "none",
        assignments: [],
        match: { teamAId: "red", teamBId: "blue" },
      })
    ).toEqual({ teamA: null, teamB: null })
  })

  it.each([
    { mode: "fixed", why: "a team", assignments: [ofRed, onSideA] },
    { mode: "per_team", why: "a side", assignments: [ofRed, onSideB] },
    { mode: "none", why: "a side", assignments: [onSideA] },
    { mode: "none", why: "a team", assignments: [ofRed] },
  ] as const)(
    "RN-050: $mode rejects an assignment to $why",
    ({ mode, assignments }) => {
      expect(() =>
        goalkeepersOnField({
          mode,
          assignments,
          match: { teamAId: "red", teamBId: "blue" },
        })
      ).toThrow(RangeError)
    }
  )

  it("RN-050: rejects a match of a team against itself", () => {
    expect(() =>
      goalkeepersOnField({
        mode: "fixed",
        assignments: [],
        match: { teamAId: "red", teamBId: "red" },
      })
    ).toThrow(RangeError)
  })
})
