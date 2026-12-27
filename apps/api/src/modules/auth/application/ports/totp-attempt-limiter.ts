export const TOTP_ATTEMPT_LIMITER = Symbol("TotpAttemptLimiter")

export interface TotpAttemptLimiter {
  /** Counts one more attempt for the account; false once its limit is reached. */
  consume(userId: string): Promise<boolean>
  reset(userId: string): Promise<void>
}
