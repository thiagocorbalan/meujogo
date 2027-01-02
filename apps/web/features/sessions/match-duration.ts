import type { MatchFormat, SessionConfig } from "@meujogo/shared"

/** In minutes. A single match lasts the whole game. */
export function matchDurationOf(format: MatchFormat, { sessionDurationMin, matchDurationMin }: SessionConfig): number {
  return format === "single" ? sessionDurationMin : matchDurationMin
}
