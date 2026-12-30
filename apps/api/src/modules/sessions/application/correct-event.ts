import { correctEvent, type NewEvent } from "@meujogo/engines"
import type { MatchCorrector } from "./match-corrector.js"
import type { StoredEvent } from "./ports/match-event-store.js"
import type { MatchRef } from "./ports/match-store.js"

export interface EventRequest extends MatchRef {
  readonly userId: string
  readonly eventId: string
}

export class CorrectEvent {
  constructor(private readonly corrector: MatchCorrector) {}

  /** An event that already took the place of that one stays as it was. */
  execute(
    { eventId, ...request }: EventRequest,
    corrected: NewEvent
  ): Promise<void> {
    return this.corrector.apply(
      { ...request, replaces: eventId },
      ({ state, now }) =>
        isRepeated(state.events, corrected, eventId)
          ? { accepted: true, state }
          : correctEvent(state, { eventId, corrected }, now.getTime())
    )
  }
}

function isRepeated(
  events: readonly StoredEvent[],
  { clientEventId }: NewEvent,
  eventId: string
): boolean {
  return events.some(
    (event) =>
      event.clientEventId === clientEventId && event.replaces === eventId
  )
}
