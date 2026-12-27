import { describe, expect, it } from "vitest"
import { ForbiddenError, NotFoundError } from "./domain-error.js"
import { requireAdmin } from "./require-admin.js"

describe("requireAdmin (RN-001)", () => {
  it.each(["admin", "owner"] as const)("gives back the role %s", (role) => {
    expect(requireAdmin(role)).toBe(role)
  })

  it.each(["player", "moderator"] as const)("forbids the role %s", (role) => {
    expect(() => requireAdmin(role)).toThrow(ForbiddenError)
  })

  it("does not find the group for who has left it", () => {
    expect(() => requireAdmin(null)).toThrow(NotFoundError)
  })
})
