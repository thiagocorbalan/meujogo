import { isPossiblePlayedSecond } from "./change-clock.ts"
import { instantOfPlayedSecond, playedSeconds } from "./played-seconds.ts"
import type { MatchClock } from "./types.ts"

export interface SeenSecond {
  /** The played time on the device when it happened. */
  readonly playedS: number
  /** Ids of the pauses that the device knew when it read `playedS`. */
  readonly seenPauses: readonly string[]
}

/**
 * The second that the match was in when the device saw `playedS`, whatever pauses it
 * missed. `null` when it cannot have seen that second.
 */
export function actualSecondOf(
  clock: MatchClock,
  { playedS, seenPauses }: SeenSecond,
  now: number
): number | null {
  const seenClock = clockWithOnly(clock, seenPauses)
  if (!isPossiblePlayedSecond(seenClock, playedS, now)) return null
  return playedSeconds(clock, instantOfPlayedSecond(seenClock, playedS, now))
}

function clockWithOnly(
  clock: MatchClock,
  pauseIds: readonly string[]
): MatchClock {
  const seen = new Set(pauseIds)
  return {
    ...clock,
    pauses: clock.pauses.filter(({ clientEventId }) => seen.has(clientEventId)),
  }
}
