import { findUnvoidedEvent } from "./find-unvoided-event.ts"
import { isLineupEvent } from "./lineup.ts"
import { accepted, refused } from "./match-change.ts"
import { isSameEvent } from "./is-same-event.ts"
import { momentAt } from "./moment.ts"
import { eventAt, type NewEvent } from "./new-event.ts"
import type { MatchChange, MatchEvent, MatchState } from "./types.ts"
import { withoutEvent } from "./without-event.ts"

export interface EventCorrection {
  /** The `clientEventId` of the event as it was recorded. */
  readonly eventId: string
  /** The event as it has to be, in the same minute. A goal that does not say its assist keeps the one it has. */
  readonly corrected: NewEvent
}

/** Also after the end of the match: who may do it is up to who calls. */
export function correctEvent(
  state: MatchState,
  { eventId, corrected }: EventCorrection
): MatchChange {
  const { events } = state
  const { clientEventId } = corrected
  if (events.some((event) => event.clientEventId === clientEventId)) {
    return refused("event_id_taken")
  }
  const event = findUnvoidedEvent(events, eventId)
  if (!event) return refused("unknown_event")
  if (isLineupEvent(event)) return refused("event_not_correctable")
  if (isSameEvent(event, corrected)) return accepted(state)

  const settled = withKeptAssist(event, corrected)
  const { minuteS } = event
  const result = eventAt(
    state,
    settled,
    minuteS === null ? null : momentAt(state.clock, minuteS),
    corrected.playerId === event.playerId ? event.teamId : undefined
  )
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
  if (isLineupEvent(event)) return refused("event_not_correctable")
  return accepted(event.isVoided ? state : withoutEvent(state, eventId))
}

function withKeptAssist(event: MatchEvent, corrected: NewEvent): NewEvent {
  if (corrected.type !== "goal" || corrected.assistPlayerId !== undefined) {
    return corrected
  }
  // In a missed penalty, the related player is the goalkeeper.
  const assistPlayerId = event.type === "goal" ? event.relatedPlayerId : null
  return { ...corrected, assistPlayerId }
}
