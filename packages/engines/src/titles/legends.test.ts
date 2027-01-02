import { describe, expect, it } from "vitest"
import { legends } from "./legends.ts"

describe("legends", () => {
  it("RN-229: is who has at least 20 titles, with the total", () => {
    expect(
      legends([
        { playerId: "ana", titles: 19 },
        { playerId: "bia", titles: 20 },
        { playerId: "caio", titles: 31 },
      ])
    ).toEqual([
      { playerId: "bia", value: 20 },
      { playerId: "caio", value: 31 },
    ])
  })

  it.each([-1, 2.5])("refuses a total of %d titles", (titles) => {
    expect(() => legends([{ playerId: "ana", titles }])).toThrow(
      "titles of ana"
    )
  })
})
