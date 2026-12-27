import { createHash } from "node:crypto"
import type { Database } from "../../../db/database.js"
import type { SignInCodeRateLimiter } from "../application/ports/sign-in-code-rate-limiter.js"
import type { EmailAddress } from "../domain/email-address.js"
import type { RateLimitRule } from "../domain/rate-limit-rule.js"
import { RateLimitCounter } from "./rate-limit-counter.js"

export class DrizzleSignInCodeRateLimiter implements SignInCodeRateLimiter {
  private readonly counter: RateLimitCounter

  constructor(
    db: Database,
    private readonly rule: RateLimitRule,
    now?: () => number
  ) {
    this.counter = new RateLimitCounter(db, now)
  }

  consume(email: EmailAddress): Promise<boolean> {
    return this.counter.consume(keyFor(email), this.rule)
  }
}

function keyFor(email: EmailAddress): string {
  const digest = createHash("sha256").update(email.value).digest("hex")
  return `otp-email:${digest}`
}
