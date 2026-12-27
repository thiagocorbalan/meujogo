export interface RateLimitRule {
  /** In seconds. */
  window: number
  max: number
}
