import type { EmailAddress } from "../../domain/email-address.js"

export const SIGN_IN_CODE_RATE_LIMITER = Symbol("SignInCodeRateLimiter")

export interface SignInCodeRateLimiter {
  /** Counts one more code for the address; false once its limit is reached. */
  consume(email: EmailAddress): Promise<boolean>
}
