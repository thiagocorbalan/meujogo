import type { RateLimitRule } from "./rate-limit-rule.js"

export const TOTP_ATTEMPT_RATE_LIMIT: RateLimitRule = { window: 900, max: 10 }

// A code is accepted in its own 30-second step and in the ones right before and after.
export const TOTP_CODE_USE_LIMIT: RateLimitRule = { window: 90, max: 1 }
