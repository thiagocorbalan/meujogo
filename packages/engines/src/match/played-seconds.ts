import { assertIntegerAtLeast } from "../validation.ts"
import type { ClockPause, MatchClock } from "./types.ts"
import { assertInstant, assertPauses, inOrder } from "./validation.ts"

const SECOND_MS = 1000

/** The time since the start, without the pauses, that stops at the end. */
export function playedSeconds(clock: MatchClock, now: number): number {
  const until = lastInstantOf(clock, now)
  const pausedMs = pausesOf(clock).reduce(
    (total, { pausedAt, resumedAt }) =>
      total + Math.max(0, Math.min(resumedAt ?? until, until) - pausedAt),
    0
  )
  return Math.floor((until - clock.startedAt - pausedMs) / SECOND_MS)
}

/**
 * The first instant in which the played time was `playedS`: when the time stopped
 * in that second, the start of the pause and not its end. A second that was not
 * played yet gives the last instant there is, `now` or the end.
 */
export function instantOfPlayedSecond(
  clock: MatchClock,
  playedS: number,
  now: number
): number {
  assertIntegerAtLeast("playedS", playedS, 0)
  const last = lastInstantOf(clock, now)

  let instant = clock.startedAt + playedS * SECOND_MS
  for (const { pausedAt, resumedAt } of pausesOf(clock)) {
    if (instant <= pausedAt) break
    if (resumedAt === null) return last
    instant += resumedAt - pausedAt
  }
  return Math.min(instant, last)
}

export function lastInstantOf(
  { startedAt, endedAt }: MatchClock,
  now: number
): number {
  assertInstant("startedAt", startedAt)
  assertInstant("now", now)
  if (endedAt === null) return Math.max(startedAt, now)

  assertInstant("endedAt", endedAt)
  if (endedAt < startedAt) {
    throw new RangeError("a match cannot end before it starts")
  }
  return Math.max(startedAt, Math.min(endedAt, now))
}

export function pausesOf<Pause extends ClockPause>({
  startedAt,
  pauses,
}: {
  readonly startedAt: number
  readonly pauses: readonly Pause[]
}): Pause[] {
  const ordered = inOrder(pauses)
  assertPauses(ordered, startedAt)
  return ordered
}
