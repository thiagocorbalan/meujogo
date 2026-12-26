import { expect, test } from "vitest"
import { parseEmail } from "./email"

test("trims the address", () => {
  expect(parseEmail("  rodrigo@email.com ")).toBe("rodrigo@email.com")
})

test.each(["", "   ", "rodrigo", "rodrigo@email", "@email.com", "ro drigo@email.com", "a@b@c.com"])(
  "refuses %j",
  (value) => {
    expect(parseEmail(value)).toBeNull()
  }
)
