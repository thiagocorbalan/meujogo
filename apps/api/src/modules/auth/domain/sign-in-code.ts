export const SIGN_IN_CODE_LENGTH = 6
export const SIGN_IN_CODE_TTL_MINUTES = 5
export const SIGN_IN_CODE_ALLOWED_ATTEMPTS = 3

export interface RateLimitRule {
  window: number
  max: number
}

export const SIGN_IN_CODE_EMAIL_RATE_LIMIT: RateLimitRule = {
  window: 600,
  max: 5,
}
