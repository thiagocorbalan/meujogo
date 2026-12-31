import { whileOnField } from "./late-pause.ts"
import { accepted, refused } from "./match-change.ts"
import { eventAt, type NewGoal, type NewOwnGoal } from "./new-event.ts"
import { playedSeconds } from "./played-seconds.ts"
import { withExitsOnClock } from "./second-on-field.ts"
import type { MatchChange, MatchClock, MatchState } from "./types.ts"
import { withNewEvent } from "./with-new-event.ts"

export type LateGoal = (NewGoal | NewOwnGoal) & {
  /** In seconds of played time. Null when nobody knows it. */
  readonly minuteS: number | null
}

/** Also after the end of the match: who may do it is up to who calls. */
export function addLateGoal(
  state: MatchState,
  { minuteS, ...goal }: LateGoal,
  now: number
): MatchChange {
  const { events, clock } = state
  if (events.some((event) => event.clientEventId === goal.clientEventId)) {
    return accepted(state)
  }
  if (minuteS !== null && !wasPlayed(minuteS, clock, now)) {
    return refused("impossible_minute")
  }
  const result = eventAt(withExitsOnClock(state, now), goal, minuteS, now)
  return withNewEvent(
    state,
    minuteS === null ? result : whileOnField(state, result, minuteS)
  )
}

function wasPlayed(minuteS: number, clock: MatchClock, now: number): boolean {
  return (
    Number.isSafeInteger(minuteS) &&
    minuteS >= 0 &&
    minuteS <= playedSeconds(clock, now)
  )
}
