import type { ClockPause, MatchClock } from "../types.ts"

const START = Date.UTC(2026, 11, 29, 23)

export const PAUSE_1 = "pause-1"
export const PAUSE_2 = "pause-2"
export const PAUSE_3 = "pause-3"

/** The instant that many seconds after the start of the match. */
export const second = (elapsed: number): number =>
  START + Math.round(elapsed * 1000)

export const pause = (
  clientEventId: string,
  from: number,
  to: number | null
): ClockPause => ({
  clientEventId,
  pausedAt: second(from),
  resumedAt: to === null ? null : second(to),
})

export const clockWith = (pauses: readonly ClockPause[]): MatchClock => ({
  startedAt: START,
  endedAt: null,
  pauses,
})
