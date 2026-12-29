import { describe, expect, it } from "vitest"
import {
  NotEnoughDefaultVestsError,
  requireDefaultVests,
} from "./default-vests.js"

function vestSet(defaults: number, extras: number) {
  return Array.from({ length: defaults + extras }, (_, index) => ({
    isDefault: index < defaults,
  }))
}

const describeLack = (defaults: number) => ({ vests: [`only ${defaults}`] })

describe("requireDefaultVests (RN-014)", () => {
  it.each([
    [3, 0, 3],
    [4, 0, 3],
    [2, 5, 2],
  ])(
    "accepts %i defaults and %i extras for %i teams",
    (defaults, extras, teams) => {
      expect(() =>
        requireDefaultVests(vestSet(defaults, extras), teams, describeLack)
      ).not.toThrow()
    }
  )

  it("counts only the defaults, and leaves the text to who asks", () => {
    const refused = () => requireDefaultVests(vestSet(2, 7), 3, describeLack)

    expect(refused).toThrow(NotEnoughDefaultVestsError)
    expect(refused).toThrow(
      expect.objectContaining({
        code: "not_enough_default_vests",
        details: { fields: { vests: ["only 2"] } },
      })
    )
  })
})
