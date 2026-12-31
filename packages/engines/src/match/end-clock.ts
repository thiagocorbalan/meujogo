import type { MatchClock } from "./types.ts"

/**
 * Ends at `now`, or at the last instant that the match has when the clock went back.
 * An end that the clock already has is replaced.
 */
export function endClock(
  clock: MatchClock,
  now: number
): MatchClock & { readonly endedAt: number } {
  const endedAt = clock.pauses.reduce(
    (last, { pausedAt, resumedAt }) => Math.max(last, resumedAt ?? pausedAt),
    Math.max(clock.startedAt, now)
  )
  return {
    ...clock,
    endedAt,
    pauses: clock.pauses.map((pause) =>
      pause.resumedAt === null ? { ...pause, resumedAt: endedAt } : pause
    ),
  }
}
