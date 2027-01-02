import { countPlannedMatches, type MatchTimes } from "./planned-matches.js"
import type { MatchFormat, Session } from "./session.js"

export type MatchPlan = Pick<Session, "matchFormat" | "plannedMatches">

export function planMatches(
  matchFormat: MatchFormat,
  times: MatchTimes
): MatchPlan {
  return {
    matchFormat,
    plannedMatches: matchFormat === "single" ? 1 : countPlannedMatches(times),
  }
}

/** In minutes. A single match lasts the whole game. */
export function matchDurationOf({
  matchFormat,
  config: { sessionDurationMin, matchDurationMin },
}: {
  readonly matchFormat: MatchFormat
  readonly config: MatchTimes
}): number {
  return matchFormat === "single" ? sessionDurationMin : matchDurationMin
}
