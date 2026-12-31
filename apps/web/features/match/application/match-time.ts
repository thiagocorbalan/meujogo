import { playedSeconds, remainingSeconds, type MatchClock } from "@meujogo/engines"
import type { Match, MatchPause } from "@meujogo/shared"
import { serverTimeAt, type DeviceMoment } from "../../../lib/server-clock"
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

/** The played time at an hour of the server. */
export function playedAt(match: ReceivedMatch, atMs: number): number {
  return playedSeconds(clockOf(match), atMs)
}

export function remainingAt(match: ReceivedMatch, moment: DeviceMoment): number {
  return remainingSeconds({ durationMin: match.durationMin, playedS: playedAt(match, serverTimeAt(match, moment)) })
}

export function openPauseOf({ pauses }: Match): MatchPause | undefined {
  return pauses.find(({ resumedAt }) => resumedAt === null)
}
