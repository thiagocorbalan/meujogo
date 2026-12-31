import { findUnvoidedEvent } from "./find-unvoided-event.ts"
import { lineLimitOf, lineSizeOf } from "./line-size.ts"
import { isLineupEvent, staysUntil, staysWithout } from "./lineup.ts"
import { accepted, refused } from "./match-change.ts"
import type {
  LineupEvent,
  MatchChange,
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
  if (!stays || wasPlaceTaken(state, event, stays)) {
    return refused("not_last_event")
  }
  return accepted({ ...undone, stays })
}

/** Somebody went to the line only because of the event, and it does not fit everybody back. */
function wasPlaceTaken(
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
