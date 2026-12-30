import { playedSeconds, remainingSeconds, type MatchClock } from "@meujogo/engines"
import type { Match, MatchPause } from "@meujogo/shared"
import { serverTimeAt } from "../../../lib/server-clock"
import type { ReceivedMatch } from "./match-gateway"

export function clockOf({ startedAt, endedAt, pauses }: Match): MatchClock {
  return {
    startedAt: Date.parse(startedAt),
    endedAt: endedAt === null ? null : Date.parse(endedAt),
    pauses: pauses.map(({ clientEventId, pausedAt, resumedAt }) => ({
      clientEventId,
      pausedAt: Date.parse(pausedAt),
      resumedAt: resumedAt === null ? null : Date.parse(resumedAt),
    })),
  }
}

/** The played time that the server had at a moment of the clock of the device. */
export function playedAt(match: ReceivedMatch, momentMs: number): number {
  return playedSeconds(clockOf(match), serverTimeAt(match, momentMs))
}

export function remainingAt(match: ReceivedMatch, momentMs: number): number {
  return remainingSeconds({ durationMin: match.durationMin, playedS: playedAt(match, momentMs) })
}

export function openPauseOf({ pauses }: Match): MatchPause | undefined {
  return pauses.find(({ resumedAt }) => resumedAt === null)
}
