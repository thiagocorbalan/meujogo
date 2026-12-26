import { describe, expect, it } from "vitest"
import { hasMinimumRole } from "./group-role.js"

describe("hasMinimumRole (RN-001)", () => {
  it.each([
    ["player", "player", true],
    ["player", "moderator", false],
    ["player", "admin", false],
    ["player", "owner", false],
    ["moderator", "player", true],
    ["moderator", "moderator", true],
    ["moderator", "admin", false],
    ["moderator", "owner", false],
    ["admin", "player", true],
    ["admin", "moderator", true],
    ["admin", "admin", true],
    ["admin", "owner", false],
    ["owner", "player", true],
    ["owner", "moderator", true],
    ["owner", "admin", true],
    ["owner", "owner", true],
  ] as const)("%s on a route for %s: %s", (role, minimum, allowed) => {
    expect(hasMinimumRole(role, minimum)).toBe(allowed)
  })
})
