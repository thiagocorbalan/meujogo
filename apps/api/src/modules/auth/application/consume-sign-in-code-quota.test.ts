import { describe, expect, it } from "vitest"
import {
  InvalidEmailAddressError,
  SignInCodeRateLimitedError,
} from "../domain/auth-errors.js"
import type { EmailAddress } from "../domain/email-address.js"
import { ConsumeSignInCodeQuota } from "./consume-sign-in-code-quota.js"
import type { SignInCodeRateLimiter } from "./ports/sign-in-code-rate-limiter.js"

class FakeRateLimiter implements SignInCodeRateLimiter {
  readonly consumed: string[] = []
  constructor(private readonly remaining: number) {}

  async consume(email: EmailAddress) {
    this.consumed.push(email.value)
    return this.consumed.length <= this.remaining
  }
}

describe("ConsumeSignInCodeQuota", () => {
  it("lets the request through while within the limit", async () => {
    const limiter = new FakeRateLimiter(1)

    await expect(
      new ConsumeSignInCodeQuota(limiter).execute("thiago@example.com")
    ).resolves.toBeUndefined()
  })

  it("refuses once the limit is reached", async () => {
    const quota = new ConsumeSignInCodeQuota(new FakeRateLimiter(1))
    await quota.execute("thiago@example.com")

    await expect(quota.execute("thiago@example.com")).rejects.toBeInstanceOf(
      SignInCodeRateLimitedError
    )
  })

  it("counts the normalized address", async () => {
    const limiter = new FakeRateLimiter(3)

    await new ConsumeSignInCodeQuota(limiter).execute(" Thiago@Example.com ")

    expect(limiter.consumed).toEqual(["thiago@example.com"])
  })

  it("rejects an invalid address before counting it", async () => {
    const limiter = new FakeRateLimiter(3)

    await expect(
      new ConsumeSignInCodeQuota(limiter).execute("not-an-email")
    ).rejects.toBeInstanceOf(InvalidEmailAddressError)
    expect(limiter.consumed).toEqual([])
  })
})
