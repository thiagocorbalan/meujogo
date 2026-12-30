import { playedSeconds, remainingSeconds } from "@meujogo/engines"
import type { Match, MatchPause } from "@meujogo/shared"
import { serverTimeAt, type Received } from "./server-clock"

/** The played time that the server had at a moment of `performance.now()`. */
export function playedAt(match: Received<Match>, momentMs?: number): number {
  const clock = {
    startedAt: Date.parse(match.startedAt),
    endedAt: match.endedAt === null ? null : Date.parse(match.endedAt),
    pauses: match.pauses.map(({ clientEventId, pausedAt, resumedAt }) => ({
      clientEventId,
      pausedAt: Date.parse(pausedAt),
      resumedAt: resumedAt === null ? null : Date.parse(resumedAt),
    })),
  }
  return playedSeconds(clock, serverTimeAt(match, momentMs))
}

export function remainingNow(match: Received<Match>): number {
  return remainingSeconds({ durationMin: match.durationMin, playedS: playedAt(match) })
}

export function openPauseOf({ pauses }: Match): MatchPause | undefined {
  return pauses.find(({ resumedAt }) => resumedAt === null)
}
