import { describe, expect, it } from "vitest"
import { AccessWindow } from "./access-window.js"

const NOW = Date.parse("2026-12-26T12:00:00Z")
const window = new AccessWindow(900, () => NOW)

const ago = (milliseconds: number) => new Date(NOW - milliseconds)

describe("AccessWindow (RN-191)", () => {
  it.each([0, 1, 899_999])("contains a moment %i ms ago", (milliseconds) => {
    expect(window.contains(ago(milliseconds))).toBe(true)
  })

  it.each([900_000, 900_001, 86_400_000])(
    "leaves out a moment %i ms ago",
    (milliseconds) => {
      expect(window.contains(ago(milliseconds))).toBe(false)
    }
  )

  it("leaves out a moment in the future", () => {
    expect(window.contains(ago(-1))).toBe(false)
  })

  it("leaves out a missing or invalid moment", () => {
    expect(window.contains(null)).toBe(false)
    expect(window.contains(new Date(Number.NaN))).toBe(false)
  })
})
