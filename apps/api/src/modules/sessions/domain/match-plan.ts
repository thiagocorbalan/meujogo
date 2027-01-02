import { countPlannedMatches, type MatchTimes } from "./planned-matches.js"
import { SingleMatchNeedsTwoTeamsError } from "./session-errors.js"
import type { MatchFormat, Session } from "./session.js"

const TEAMS_OF_SINGLE_MATCH = 2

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

export function requireTeamsFor(
  matchFormat: MatchFormat,
  teamCount: number
): void {
  if (matchFormat === "single" && teamCount !== TEAMS_OF_SINGLE_MATCH) {
    throw new SingleMatchNeedsTwoTeamsError()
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
