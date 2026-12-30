import { playedSeconds } from "./played-seconds.ts"
import type { MatchClock } from "./types.ts"

/**
 * Where to look for who was on the field in that minute. A pause that arrives late
 * takes back played time, and the event may be beyond what is left.
 */
export function secondOnField(
  minuteS: number | null,
  clock: MatchClock,
  now: number
): number | null {
  return minuteS === null ? null : Math.min(minuteS, playedSeconds(clock, now))
}
