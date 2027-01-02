import { describe, expect, it } from "vitest"
import { isListed } from "./season-eligibility.js"

describe("isListed (RN-037, RN-228)", () => {
  it.each([
    ["regular", "active", true, true],
    ["regular", "injured", true, true],
    ["regular", "inactive", false, false],
    ["guest", "active", false, true],
    ["guest", "injured", false, true],
    ["guest", "inactive", false, false],
  ] as const)(
    "a %s who is %s is in the list: %s, and with the guests: %s",
    (type, status, byDefault, withGuests) => {
      const player = { type, status }

      expect(isListed(player, { includeGuests: false })).toBe(byDefault)
      expect(isListed(player, { includeGuests: true })).toBe(withGuests)
    }
  )
})
