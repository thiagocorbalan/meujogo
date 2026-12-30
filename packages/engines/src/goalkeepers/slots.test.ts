import { describe, expect, it } from "vitest"
import { goalkeeperSlots } from "./slots.ts"

describe("goalkeeperSlots", () => {
  it.each([
    { teamIds: ["red", "blue"] },
    { teamIds: ["red", "blue", "green", "white"] },
  ])("RN-050: fixed has one slot per side for $teamIds", ({ teamIds }) => {
    expect(goalkeeperSlots("fixed", teamIds)).toEqual([
      { side: "a" },
      { side: "b" },
    ])
  })

  it("RN-050: per_team has one slot per team, in the given order", () => {
    expect(goalkeeperSlots("per_team", ["red", "blue", "green"])).toEqual([
      { teamId: "red" },
      { teamId: "blue" },
      { teamId: "green" },
    ])
  })

  it("RN-050: none has no slot", () => {
    expect(goalkeeperSlots("none", ["red", "blue"])).toEqual([])
  })

  it.each(["fixed", "per_team", "none"] as const)(
    "RN-050: %s rejects a repeated team",
    (mode) => {
      expect(() => goalkeeperSlots(mode, ["red", "red"])).toThrow(RangeError)
    }
  )
})
