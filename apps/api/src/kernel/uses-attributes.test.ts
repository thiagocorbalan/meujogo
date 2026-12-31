import { describe, expect, it } from "vitest"
import { usesAttributes } from "./uses-attributes.js"

describe("usesAttributes", () => {
  it.each([
    ["outfield", "fixed", true],
    ["goalkeeper", "fixed", false],
    ["goalkeeper", "per_team", false],
    ["goalkeeper", "none", true],
  ] as const)("%s with the strategy %s: %s", (position, mode, uses) => {
    expect(usesAttributes({ position }, mode)).toBe(uses)
  })
})
