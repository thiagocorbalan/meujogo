import { actualSecondOf, type SeenSecond } from "./actual-second.ts"
import { secondToRecord, whileOnField } from "./late-pause.ts"
import { accepted, refused } from "./match-change.ts"
import {
  eventAt,
  type NewGoal,
  type NewMissedPenalty,
  type NewOwnGoal,
} from "./new-event.ts"
import { withExitsOnClock } from "./second-on-field.ts"
import type { MatchChange, MatchState } from "./types.ts"
import { withNewEvent } from "./with-new-event.ts"

export interface RecordGoal extends NewGoal, SeenSecond {
  readonly assistPlayerId?: string | undefined
}

export interface RecordOwnGoal extends NewOwnGoal, SeenSecond {}

export interface RecordMissedPenalty extends NewMissedPenalty, SeenSecond {}

export type RecordEvent = RecordGoal | RecordOwnGoal | RecordMissedPenalty

/** Already recorded, even if voided since then, the first one stays. */
export function recordEvent(
  state: MatchState,
  command: RecordEvent,
  now: number
): MatchChange {
  const { events, clock } = state
  if (events.some((event) => event.clientEventId === command.clientEventId)) {
    return accepted(state)
  }
  if (clock.endedAt !== null) return refused("match_not_running")
  const minuteS = actualSecondOf(clock, command, now)
  if (minuteS === null) return refused("impossible_played_second")
  const result = eventAt(withExitsOnClock(state, now), command, minuteS, now)
  return withNewEvent(
    state,
    whileOnField(state, result, secondToRecord(state, minuteS))
  )
}
