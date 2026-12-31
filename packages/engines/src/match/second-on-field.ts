import { pausesOf, playedSeconds } from "./played-seconds.ts"
import type { MatchClock, MatchStay } from "./types.ts"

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

/**
 * With the entries that such a pause left beyond the played time back to its start,
 * so that who is on the field already is there.
 */
export function staysOnClock(
  stays: readonly MatchStay[],
  clock: MatchClock,
  now: number
): readonly MatchStay[] {
  const playedS = playedSeconds(clock, now)
  const pausedAt = pausesOf(clock).at(-1)?.pausedAt
  if (pausedAt === undefined) return stays
  const pausedAtS = playedSeconds(clock, pausedAt)
  return stays.map((stay) =>
    stay.enteredAtS > playedS ? { ...stay, enteredAtS: pausedAtS } : stay
  )
}
