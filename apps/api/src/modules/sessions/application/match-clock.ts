import type { ClockPause, ReceivedClock } from "@meujogo/engines"
import type { Match, MatchPause } from "../domain/match.js"

export function toClock({
  startedAt,
  endedAt,
  pauses,
}: Pick<Match, "startedAt" | "endedAt" | "pauses">): ReceivedClock {
  return {
    startedAt: startedAt.getTime(),
    endedAt: endedAt?.getTime() ?? null,
    pauses: pauses.map((pause) => ({
      clientEventId: pause.clientEventId,
      pausedAt: pause.pausedAt.getTime(),
      resumedAt: pause.resumedAt?.getTime() ?? null,
      resumeReceivedAt: pause.resumeReceivedAt?.getTime() ?? null,
    })),
  }
}

/** `now` is when the server learned of what is new in the pause. */
export function toPause(
  { clientEventId, pausedAt, resumedAt }: ClockPause,
  now: number
): MatchPause {
  const isOpen = resumedAt === null
  return {
    clientEventId,
    pausedAt: new Date(pausedAt),
    resumedAt: isOpen ? null : new Date(resumedAt),
    // The clock of the server may have gone back.
    resumeReceivedAt: isOpen ? null : new Date(Math.max(resumedAt, now)),
  }
}

/** `now`, or the last instant that the match has when the clock went back. */
export function endOf(
  { startedAt, pauses }: ReceivedClock,
  now: number
): number {
  return pauses.reduce(
    (last, { pausedAt, resumedAt }) => Math.max(last, resumedAt ?? pausedAt),
    Math.max(startedAt, now)
  )
}
