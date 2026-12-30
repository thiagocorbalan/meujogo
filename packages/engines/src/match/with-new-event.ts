import { accepted } from "./match-change.ts"
import type { NewEventResult } from "./new-event.ts"
import type { MatchChange, MatchState } from "./types.ts"

/** Whoever recorded it can undo it, and no longer the one before. */
export function withNewEvent(
  state: MatchState,
  result: NewEventResult
): MatchChange {
  if (!result.accepted) return result
  const { event } = result
  return accepted({
    ...state,
    events: [...state.events, event],
    undoableEventId: event.clientEventId,
  })
}
