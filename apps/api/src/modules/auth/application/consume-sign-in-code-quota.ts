import { SignInCodeRateLimitedError } from "../domain/auth-errors.js"
import { EmailAddress } from "../domain/email-address.js"
import type { SignInCodeRateLimiter } from "./ports/sign-in-code-rate-limiter.js"

export class ConsumeSignInCodeQuota {
  constructor(private readonly rateLimiter: SignInCodeRateLimiter) {}

  async execute(email: string): Promise<void> {
    const address = EmailAddress.parse(email)
    if (!(await this.rateLimiter.consume(address))) {
      throw new SignInCodeRateLimitedError()
    }
  }
}
