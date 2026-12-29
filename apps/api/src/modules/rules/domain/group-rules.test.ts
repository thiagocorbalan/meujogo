import { describe, expect, it } from "vitest"
import { hasUnseenVersion } from "./group-rules.js"

const rules = {
  contentMd: "# Regras",
  version: 3,
  updatedAt: new Date("2026-12-27T12:00:00Z"),
}

describe("hasUnseenVersion (RN-017)", () => {
  it.each([
    ["never saw any", rules, null, true],
    ["saw an older one", rules, 2, true],
    ["saw the current one", rules, 3, false],
    ["has no rules to see", null, null, false],
  ])("for who %s", (_case, current, seenVersion, expected) => {
    expect(hasUnseenVersion(current, seenVersion)).toBe(expected)
  })
})
