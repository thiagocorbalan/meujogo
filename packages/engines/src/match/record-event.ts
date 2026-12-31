import type { SeenSecond } from "./actual-second.ts"
import { accepted, refused } from "./match-change.ts"
import { momentSeen } from "./moment.ts"
import {
  eventAt,
  type NewGoal,
  type NewMissedPenalty,
  type NewOwnGoal,
} from "./new-event.ts"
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
  const moment = momentSeen(clock, command, now)
  if (!moment) return refused("impossible_played_second")
  return withNewEvent(state, eventAt(state, command, moment))
}
