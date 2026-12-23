import { SignInCodeRateLimitedError } from "../domain/auth-errors.js"
import { EmailAddress } from "../domain/email-address.js"
import type { SignInCodeMailer } from "./ports/sign-in-code-mailer.js"
import type { SignInCodeRateLimiter } from "./ports/sign-in-code-rate-limiter.js"

export interface SignInCodeRequest {
  email: string
  code: string
}

export class DeliverSignInCode {
  constructor(
    private readonly rateLimiter: SignInCodeRateLimiter,
    private readonly mailer: SignInCodeMailer
  ) {}

  async execute({ email, code }: SignInCodeRequest): Promise<void> {
    const address = EmailAddress.parse(email)
    if (!(await this.rateLimiter.consume(address))) {
      throw new SignInCodeRateLimitedError()
    }
    await this.mailer.send(address, code)
  }
}
