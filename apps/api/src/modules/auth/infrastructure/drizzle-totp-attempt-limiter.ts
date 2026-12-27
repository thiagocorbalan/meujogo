import type { Database } from "../../../db/database.js"
import type { TotpAttemptLimiter } from "../application/ports/totp-attempt-limiter.js"
import { TOTP_ATTEMPT_RATE_LIMIT } from "../domain/totp.js"
import { RateLimitCounter } from "./rate-limit-counter.js"

export class DrizzleTotpAttemptLimiter implements TotpAttemptLimiter {
  private readonly counter: RateLimitCounter

  constructor(db: Database, now?: () => number) {
    this.counter = new RateLimitCounter(db, now)
  }

  consume(userId: string): Promise<boolean> {
    return this.counter.consume(keyFor(userId), TOTP_ATTEMPT_RATE_LIMIT)
  }

  reset(userId: string): Promise<void> {
    return this.counter.reset(keyFor(userId))
  }
}

function keyFor(userId: string): string {
  return `totp-attempts:${userId}`
}
