import { describe, expect, it } from "vitest"
import { InvalidEmailAddressError } from "../domain/auth-errors.js"
import type { EmailAddress } from "../domain/email-address.js"
import { DeliverSignInCode } from "./deliver-sign-in-code.js"
import type { SignInCodeMailer } from "./ports/sign-in-code-mailer.js"

class FakeMailer implements SignInCodeMailer {
  readonly sent: { to: string; code: string }[] = []

  async send(to: EmailAddress, code: string) {
    this.sent.push({ to: to.value, code })
  }
}

describe("DeliverSignInCode", () => {
  it("sends the code to the normalized address", async () => {
    const mailer = new FakeMailer()

    await new DeliverSignInCode(mailer).execute({
      email: " Thiago@Example.com ",
      code: "123456",
    })

    expect(mailer.sent).toEqual([{ to: "thiago@example.com", code: "123456" }])
  })

  it("rejects an invalid address without sending", async () => {
    const mailer = new FakeMailer()

    await expect(
      new DeliverSignInCode(mailer).execute({ email: "nope", code: "1" })
    ).rejects.toBeInstanceOf(InvalidEmailAddressError)
    expect(mailer.sent).toEqual([])
  })
})
