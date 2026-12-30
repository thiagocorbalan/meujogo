import { findUnvoidedEvent } from "./find-unvoided-event.ts"
import { accepted, refused } from "./match-change.ts"
import { eventAt, type NewEvent } from "./new-event.ts"
import type { MatchChange, MatchEvent, MatchState } from "./types.ts"
import { withoutEvent } from "./without-event.ts"

export interface EventCorrection {
  /** The `clientEventId` of the event as it was recorded. */
  readonly eventId: string
  /** The whole event as it has to be, in the same minute. */
  readonly corrected: NewEvent
}

/** Also after the end of the match: who may do it is up to who calls. */
export function correctEvent(
  state: MatchState,
  { eventId, corrected }: EventCorrection,
  now: number
): MatchChange {
  const { events } = state
  const { clientEventId } = corrected
  if (events.some((event) => event.clientEventId === clientEventId)) {
    return refused("event_id_taken")
  }
  const event = findUnvoidedEvent(events, eventId)
  if (!event) return refused("unknown_event")
  if (isAlready(event, corrected)) return accepted(state)

  const result = eventAt(state, corrected, event.minuteS, now)
  if (!result.accepted) return result
  const voided = withoutEvent(state, eventId)
  return accepted({ ...voided, events: [...voided.events, result.event] })
}

/** Also after the end of the match: who may do it is up to who calls. */
export function deleteEvent(state: MatchState, eventId: string): MatchChange {
  const event = state.events.find(
    ({ clientEventId }) => clientEventId === eventId
  )
  if (!event) return refused("unknown_event")
  return accepted(event.isVoided ? state : withoutEvent(state, eventId))
}

function isAlready(event: MatchEvent, corrected: NewEvent): boolean {
  if (event.playerId !== corrected.playerId) return false
  switch (corrected.type) {
    case "goal":
      return (
        event.type === "goal" &&
        event.isPenalty === corrected.isPenalty &&
        event.relatedPlayerId === (corrected.assistPlayerId ?? null)
      )
    case "own_goal":
      return event.type === "own_goal"
    case "missed_penalty":
      return (
        event.type === "missed_penalty" && event.result === corrected.result
      )
  }
}
