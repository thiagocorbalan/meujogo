import { describe, expect, it } from "vitest"
import { NotEnoughDefaultVestsError } from "../../../kernel/default-vests.js"
import { requireVestPerTeam } from "./venue.js"

function vestSet(defaults: number, extras: number) {
  return Array.from({ length: defaults + extras }, (_, index) => ({
    name: `Cor ${index}`,
    hex: `#00000${index}`,
    isDefault: index < defaults,
  }))
}

describe("requireVestPerTeam (RN-014)", () => {
  it.each([
    [3, 0, 3],
    [4, 0, 3],
    [2, 5, 2],
  ])(
    "accepts %i defaults and %i extras for %i teams",
    (defaults, extras, teams) => {
      expect(() =>
        requireVestPerTeam(vestSet(defaults, extras), teams)
      ).not.toThrow()
    }
  )

  it.each([
    [0, 0, 3],
    [2, 0, 3],
    [2, 7, 3],
    [5, 0, 6],
  ])(
    "rejects %i defaults and %i extras for %i teams",
    (defaults, extras, teams) => {
      expect(() =>
        requireVestPerTeam(vestSet(defaults, extras), teams)
      ).toThrow(NotEnoughDefaultVestsError)
    }
  )

  it("tells how many teams the group plays with, on the field", () => {
    expect(() => requireVestPerTeam(vestSet(3, 0), 4)).toThrow(
      expect.objectContaining({
        details: {
          fields: {
            vestSet: ["Faltam cores: o grupo joga com até 4 times."],
          },
        },
      })
    )
  })
})
