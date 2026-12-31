import { findUnvoidedEvent } from "./find-unvoided-event.ts"
import { isLineupEvent, staysWithout } from "./lineup.ts"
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
  const event = findUnvoidedEvent(state.events, targetId)
  if (!event) return accepted(state)
  if (state.clock.endedAt !== null || targetId !== state.undoableEventId) {
    return refused("not_last_event")
  }
  const undone = withoutEvent(state, targetId)
  if (!isLineupEvent(event)) return accepted(undone)
  const stays = staysWithout(state, event)
  return stays ? accepted({ ...undone, stays }) : refused("not_last_event")
}
