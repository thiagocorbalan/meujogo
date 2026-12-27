import { TotpRateLimitedError } from "../domain/auth-errors.js"
import { requireSuperadmin, type AuthSession } from "../domain/auth-session.js"
import type { TotpAttemptLimiter } from "./ports/totp-attempt-limiter.js"

export class ConsumeTotpAttempt {
  constructor(private readonly attempts: TotpAttemptLimiter) {}

  async execute(session: AuthSession | null): Promise<void> {
    const { user } = requireSuperadmin(session)
    if (!(await this.attempts.consume(user.id))) {
      throw new TotpRateLimitedError()
    }
  }
}
