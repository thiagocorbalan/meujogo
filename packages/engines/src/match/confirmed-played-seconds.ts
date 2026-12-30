import { lastInstantOf, pausesOf, playedSeconds } from "./played-seconds.ts"
import type { ReceivedClock } from "./types.ts"

/** For the delay of the network in all the pauses together: beyond it, the confirmed time falls behind the played one. */
const ARRIVAL_TOLERANCE_S = 5
const SECOND_MS = 1000

/**
 * The played time that does not rest on the word of a device: from the start of a
 * pause until its resume arrived, only the device knows how much was played.
 */
export function confirmedPlayedSeconds(
  clock: ReceivedClock,
  now: number
): number {
  const until = lastInstantOf(clock, now)
  let confirmedMs = 0
  let knownFrom = clock.startedAt
  for (const { pausedAt, resumeReceivedAt } of pausesOf(clock)) {
    confirmedMs += Math.max(0, Math.min(pausedAt, until) - knownFrom)
    knownFrom = Math.max(knownFrom, resumeReceivedAt ?? until)
  }
  confirmedMs += Math.max(0, until - knownFrom)
  return Math.min(
    playedSeconds(clock, now),
    Math.floor(confirmedMs / SECOND_MS) + ARRIVAL_TOLERANCE_S
  )
}
