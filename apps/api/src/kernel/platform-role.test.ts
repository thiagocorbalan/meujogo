import { describe, expect, it } from "vitest"
import { toPlatformRole } from "./platform-role.js"

describe("toPlatformRole (RN-190)", () => {
  it("keeps the exact superadmin", () => {
    expect(toPlatformRole("superadmin")).toBe("superadmin")
  })

  it.each([
    null,
    undefined,
    "",
    "user",
    "admin",
    "support",
    "Superadmin",
    " superadmin",
    "superadmin,user",
    "user,superadmin",
  ])("reads %o as user", (value) => {
    expect(toPlatformRole(value)).toBe("user")
  })
})
