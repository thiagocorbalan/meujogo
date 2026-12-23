import { describe, expect, it } from "vitest"
import { EmailAddress } from "../domain/email-address.js"
import { LogSignInCodeMailer } from "./log-sign-in-code-mailer.js"

describe("LogSignInCodeMailer", () => {
  it("writes the address and the code to the log", async () => {
    const lines: string[] = []

    await new LogSignInCodeMailer({ log: (line) => lines.push(line) }).send(
      EmailAddress.parse("thiago@example.com"),
      "482913"
    )

    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain("thiago@example.com")
    expect(lines[0]).toContain("482913")
  })
})
