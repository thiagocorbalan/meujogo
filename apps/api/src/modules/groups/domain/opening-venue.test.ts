import { describe, expect, it } from "vitest"
import { openingVenue } from "./opening-venue.js"

const vests = (defaults: number, extras = 0) =>
  Array.from({ length: defaults + extras }, (_, index) => ({
    name: `Cor ${index}`,
    hex: `#00000${index}`,
    isDefault: index < defaults,
  }))

describe("openingVenue (RN-013, RN-014)", () => {
  it("is the default venue, with nothing in what was not answered", () => {
    expect(openingVenue({ name: "Arena", vestSet: vests(3, 1) }, 3)).toEqual({
      name: "Arena",
      address: null,
      mapsUrl: null,
      vestSet: vests(3, 1),
      isDefault: true,
    })
  })

  it("points at the vests of the form when a team has none", () => {
    const refused = () =>
      openingVenue({ name: "Arena", vestSet: vests(2, 5) }, 3)

    expect(refused).toThrow(
      expect.objectContaining({
        code: "not_enough_default_vests",
        details: {
          fields: {
            "venue.vestSet": ["Faltam cores: o grupo joga com até 3 times."],
          },
        },
      })
    )
  })
})
