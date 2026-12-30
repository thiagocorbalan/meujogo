import type { MatchState } from "./types.ts"

/** Voided and not removed, so that the same event does not come back when it arrives again. */
export function withoutEvent(state: MatchState, eventId: string): MatchState {
  const { events, undoableEventId } = state
  return {
    ...state,
    events: events.map((event) =>
      event.clientEventId === eventId ? { ...event, isVoided: true } : event
    ),
    undoableEventId: undoableEventId === eventId ? null : undoableEventId,
  }
}
