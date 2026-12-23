import { describe, expect, it } from "vitest"
import {
  InvalidEmailAddressError,
  SignInCodeRateLimitedError,
} from "../domain/auth-errors.js"
import type { EmailAddress } from "../domain/email-address.js"
import { DeliverSignInCode } from "./deliver-sign-in-code.js"
import type { SignInCodeMailer } from "./ports/sign-in-code-mailer.js"
import type { SignInCodeRateLimiter } from "./ports/sign-in-code-rate-limiter.js"

class FakeMailer implements SignInCodeMailer {
  readonly sent: { to: string; code: string }[] = []

  async send(to: EmailAddress, code: string) {
    this.sent.push({ to: to.value, code })
  }
}

class FakeRateLimiter implements SignInCodeRateLimiter {
  readonly consumed: string[] = []
  constructor(private readonly remaining: number) {}

  async consume(email: EmailAddress) {
    this.consumed.push(email.value)
    return this.consumed.length <= this.remaining
  }
}

function setup(remaining = 3) {
  const mailer = new FakeMailer()
  const limiter = new FakeRateLimiter(remaining)
  return { mailer, limiter, deliver: new DeliverSignInCode(limiter, mailer) }
}

describe("DeliverSignInCode", () => {
  it("sends the code while within the limit", async () => {
    const { mailer, deliver } = setup()

    await deliver.execute({ email: "thiago@example.com", code: "123456" })

    expect(mailer.sent).toEqual([{ to: "thiago@example.com", code: "123456" }])
  })

  it("refuses and sends nothing once the limit is reached", async () => {
    const { mailer, deliver } = setup(1)
    await deliver.execute({ email: "thiago@example.com", code: "111111" })

    await expect(
      deliver.execute({ email: "thiago@example.com", code: "222222" })
    ).rejects.toBeInstanceOf(SignInCodeRateLimitedError)
    expect(mailer.sent.map((m) => m.code)).toEqual(["111111"])
  })

  it("counts the normalized address", async () => {
    const { limiter, mailer, deliver } = setup()

    await deliver.execute({ email: " Thiago@Example.com ", code: "123456" })

    expect(limiter.consumed).toEqual(["thiago@example.com"])
    expect(mailer.sent[0]?.to).toBe("thiago@example.com")
  })

  it("rejects an invalid address before counting it", async () => {
    const { limiter, deliver } = setup()

    await expect(
      deliver.execute({ email: "not-an-email", code: "123456" })
    ).rejects.toBeInstanceOf(InvalidEmailAddressError)
    expect(limiter.consumed).toEqual([])
  })
})
