import { describe, expect, it } from "vitest"
import { changeoverEnd } from "./changeover-end.ts"

const FINISHED_AT = Date.parse("2026-12-29T23:10:00Z")

describe("changeoverEnd", () => {
  it("counts the minutes from the end of the last match", () => {
    const end = changeoverEnd({ lastFinishedAt: FINISHED_AT, changeoverMin: 2 })
    expect(new Date(end).toISOString()).toBe("2026-12-29T23:12:00.000Z")
    expect(
      changeoverEnd({ lastFinishedAt: FINISHED_AT, changeoverMin: 0 })
    ).toBe(FINISHED_AT)
  })

  it.each([-1, 1.5, Number.NaN])("refuses %s minutes", (changeoverMin) => {
    expect(() =>
      changeoverEnd({ lastFinishedAt: FINISHED_AT, changeoverMin })
    ).toThrow(RangeError)
  })
})
