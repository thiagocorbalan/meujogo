import { describe, expect, it } from "vitest"
import { InvalidEmailAddressError } from "./auth-errors.js"
import { EmailAddress } from "./email-address.js"

describe("EmailAddress", () => {
  it("trims and lowercases the address", () => {
    expect(EmailAddress.parse("  Thiago@Example.COM ").value).toBe(
      "thiago@example.com"
    )
  })

  it("treats differently written addresses as the same one", () => {
    expect(
      EmailAddress.parse("A@B.co").equals(EmailAddress.parse(" a@b.co"))
    ).toBe(true)
  })

  it.each([
    "",
    "   ",
    "thiago",
    "thiago@",
    "@example.com",
    "a b@example.com",
    "a@b",
  ])("rejects %j", (raw) => {
    expect(() => EmailAddress.parse(raw)).toThrow(InvalidEmailAddressError)
  })
})
