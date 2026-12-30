import type { ClockPause, MatchClock } from "@meujogo/engines"
import type { Match, MatchPause } from "../domain/match.js"

export function toClock({
  startedAt,
  endedAt,
  pauses,
}: Pick<Match, "startedAt" | "endedAt" | "pauses">): MatchClock {
  return {
    startedAt: startedAt.getTime(),
    endedAt: endedAt?.getTime() ?? null,
    pauses: pauses.map(({ clientEventId, pausedAt, resumedAt }) => ({
      clientEventId,
      pausedAt: pausedAt.getTime(),
      resumedAt: resumedAt?.getTime() ?? null,
    })),
  }
}

export function toPause({
  clientEventId,
  pausedAt,
  resumedAt,
}: ClockPause): MatchPause {
  return {
    clientEventId,
    pausedAt: new Date(pausedAt),
    resumedAt: resumedAt === null ? null : new Date(resumedAt),
  }
}

/** `now`, or the last instant that the match has when the clock went back. */
export function endOf({ startedAt, pauses }: MatchClock, now: number): number {
  const known = pauses.map(({ pausedAt, resumedAt }) => resumedAt ?? pausedAt)
  return Math.max(startedAt, now, ...known)
}
