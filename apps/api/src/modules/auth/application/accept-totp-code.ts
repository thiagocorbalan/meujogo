import { InvalidTotpCodeError } from "../domain/auth-errors.js"
import type { TotpAttemptLimiter } from "./ports/totp-attempt-limiter.js"
import type { UsedTotpCodes } from "./ports/used-totp-codes.js"

/** Runs on a code that already matched: it still counts only once (RFC 6238 §5.2). */
export class AcceptTotpCode {
  constructor(
    private readonly attempts: TotpAttemptLimiter,
    private readonly usedCodes: UsedTotpCodes
  ) {}

  async execute(userId: string, code: string): Promise<void> {
    if (!(await this.usedCodes.claim(userId, code))) {
      throw new InvalidTotpCodeError()
    }
    await this.attempts.reset(userId)
  }
}
