import { instantOfPlayedSecond, playedSeconds } from "./played-seconds.ts"
import type {
  ClockChange,
  ClockPause,
  ClockRefusal,
  MatchClock,
} from "./types.ts"

/** How far the clock of a device may be ahead of the one of the server. */
const CLOCK_TOLERANCE_S = 5
const SECOND_MS = 1000

export interface PauseRequest {
  readonly clientEventId: string
  /** The played time on the device when it was paused. */
  readonly playedS: number
}

export interface ResumeRequest extends PauseRequest {
  /** How long the pause took on the device, where the played time stood still. */
  readonly pausedForS: number
}

/** Whether a device can have seen this second, by the clock of the server. */
export function isPossiblePlayedSecond(
  clock: MatchClock,
  playedS: number,
  now: number
): boolean {
  return (
    isWholeSecond(playedS) &&
    playedS <= playedSeconds(clock, now) + CLOCK_TOLERANCE_S
  )
}

/** Already paused, by this request or by another, the first pause stays. */
export function pauseAt(
  clock: MatchClock,
  { clientEventId, playedS }: PauseRequest,
  now: number
): ClockChange {
  if (pauseWith(clock, clientEventId)) return accepted(clock)
  if (clock.endedAt !== null) return refused("match_ended")
  if (clock.pauses.some(isOpen)) return accepted(clock)

  const lastResumedAt = lastResumeOf(clock)
  if (
    !isPossiblePlayedSecond(clock, playedS, now) ||
    playedS < playedSeconds(clock, lastResumedAt)
  ) {
    return refused("impossible_played_second")
  }
  const pausedAt = Math.max(
    lastResumedAt,
    instantOfPlayedSecond(clock, playedS, now)
  )
  return accepted({
    ...clock,
    pauses: [...clock.pauses, { clientEventId, pausedAt, resumedAt: null }],
  })
}

export function resumeAfter(
  clock: MatchClock,
  { clientEventId, playedS, pausedForS }: ResumeRequest,
  now: number
): ClockChange {
  const pause = pauseWith(clock, clientEventId)
  if (!pause) return refused("unknown_pause")
  if (!isOpen(pause)) return accepted(clock)
  if (clock.endedAt !== null) return refused("match_ended")
  if (!isPossiblePlayedSecond(clock, playedS, now)) {
    return refused("impossible_played_second")
  }

  const { pausedAt } = pause
  const latest = Math.max(pausedAt, now)
  const elapsedS = Math.ceil((latest - pausedAt) / SECOND_MS)
  if (!isWholeSecond(pausedForS) || pausedForS > elapsedS) {
    return refused("impossible_pause_length")
  }
  const resumedAt = Math.min(pausedAt + pausedForS * SECOND_MS, latest)
  return accepted({
    ...clock,
    pauses: clock.pauses.map((current) =>
      current === pause ? { ...pause, resumedAt } : current
    ),
  })
}

function pauseWith(
  { pauses }: MatchClock,
  clientEventId: string
): ClockPause | undefined {
  return pauses.find((pause) => pause.clientEventId === clientEventId)
}

function isOpen({ resumedAt }: ClockPause): boolean {
  return resumedAt === null
}

/** The start of the match when it was never paused. */
function lastResumeOf({ startedAt, pauses }: MatchClock): number {
  return pauses.reduce(
    (last, { resumedAt }) => Math.max(last, resumedAt ?? last),
    startedAt
  )
}

function isWholeSecond(seconds: number): boolean {
  return Number.isSafeInteger(seconds) && seconds >= 0
}

function accepted(clock: MatchClock): ClockChange {
  return { accepted: true, clock }
}

function refused(refusal: ClockRefusal): ClockChange {
  return { accepted: false, refusal }
}
