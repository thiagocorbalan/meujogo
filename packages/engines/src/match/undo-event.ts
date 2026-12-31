import { findUnvoidedEvent } from "./find-unvoided-event.ts"
import { lineLimitOf, lineSizeOf } from "./line-size.ts"
import {
  hasSecondGoalkeeper,
  isLineupEvent,
  staysUntil,
  staysWithout,
} from "./lineup.ts"
import { accepted, refused } from "./match-change.ts"
import type {
  LineupEvent,
  MatchChange,
  MatchRefusal,
  MatchState,
  MatchStay,
} from "./types.ts"
import { withoutEvent } from "./without-event.ts"

export interface UndoEvent {
  /** The `clientEventId` of the event, so that a repeated request does not undo another one. */
  readonly targetId: string
}

export function undoEvent(
  state: MatchState,
  { targetId }: UndoEvent
): MatchChange {
  const event = findUnvoidedEvent(state.events, targetId)
  if (!event) return accepted(state)
  if (state.clock.endedAt !== null || targetId !== state.undoableEventId) {
    return refused("not_last_event")
  }
  const undone = withoutEvent(state, targetId)
  if (!isLineupEvent(event)) return accepted(undone)
  const stays = staysWithout(state, event)
  if (!stays) return refused("not_last_event")
  if (hasSecondGoalkeeper(stays) || wasPlaceInLineTaken(state, event, stays)) {
    return refused(refusalOfTakenPlace(event))
  }
  return accepted({ ...undone, stays })
}

/** Of an event that cannot be undone because there is no room for who left. */
export function refusalOfTakenPlace({
  type,
}: Pick<LineupEvent, "type">): MatchRefusal {
  return type === "injury" ? "place_taken" : "not_last_event"
}

/** Somebody went to the line only because of the event, and it does not fit everybody back. */
function wasPlaceInLineTaken(
  state: MatchState,
  event: LineupEvent,
  undone: readonly MatchStay[]
): boolean {
  const { teamId } = event
  const size = lineSizeOf(undone, teamId)
  return (
    size > lineLimitOf(state, teamId) &&
    size > lineSizeOf(staysUntil(state, event), teamId)
  )
}
