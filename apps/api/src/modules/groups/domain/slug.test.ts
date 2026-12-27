import { describe, expect, it } from "vitest"
import { baseSlug, firstFreeSlug, isSlug } from "./slug.js"

describe("baseSlug (RN-015)", () => {
  it("keeps a slug that fits", () => {
    expect(baseSlug("racha-do-bolao")).toBe("racha-do-bolao")
  })

  it("is grupo when there is nothing to keep", () => {
    expect(baseSlug("")).toBe("grupo")
  })

  it("cuts a long slug at 50 characters", () => {
    expect(baseSlug("a".repeat(80))).toBe("a".repeat(50))
  })

  it("leaves no hyphen at the end of the cut", () => {
    expect(baseSlug(`${"a".repeat(49)}-racha`)).toBe("a".repeat(49))
  })
})

describe("isSlug (RN-015)", () => {
  it.each(["racha", "racha-2", "3", "racha-do-bolao-as-3"])(
    "accepts %j",
    (value) => {
      expect(isSlug(value)).toBe(true)
    }
  )

  it.each([
    "",
    "\u0000",
    "a\u0000b",
    "racha\n",
    "Racha",
    "bolão",
    "a b",
    "a/b",
  ])("rejects %j", (value) => {
    expect(isSlug(value)).toBe(false)
  })
})

describe("firstFreeSlug (RN-015)", () => {
  it.each([
    ["nothing taken", [], "racha"],
    ["the base taken", ["racha"], "racha-2"],
    ["the base and the 2 taken", ["racha", "racha-2"], "racha-3"],
    ["a gap in the middle", ["racha", "racha-3"], "racha-2"],
    ["only a suffixed one taken", ["racha-2"], "racha"],
    ["a similar slug", ["racha", "racha-do-ze"], "racha-2"],
  ])("with %s", (_case, taken, slug) => {
    expect(firstFreeSlug("racha", new Set(taken))).toBe(slug)
  })
})
