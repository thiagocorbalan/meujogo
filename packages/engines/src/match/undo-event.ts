import { findUnvoidedEvent } from "./find-unvoided-event.ts"
import { accepted, refused } from "./match-change.ts"
import type { MatchChange, MatchState } from "./types.ts"
import { withoutEvent } from "./without-event.ts"

export interface UndoEvent {
  /** The `clientEventId` of the event, so that a repeated request does not undo another one. */
  readonly targetId: string
}

export function undoEvent(
  state: MatchState,
  { targetId }: UndoEvent
): MatchChange {
  if (!findUnvoidedEvent(state.events, targetId)) return accepted(state)
  if (state.clock.endedAt !== null || targetId !== state.undoableEventId) {
    return refused("not_last_event")
  }
  return accepted(withoutEvent(state, targetId))
}
