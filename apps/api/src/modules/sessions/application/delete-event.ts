import { deleteEvent } from "@meujogo/engines"
import type { EventRequest } from "./event-request.js"
import type { MatchCorrector } from "./match-corrector.js"

export class DeleteEvent {
  constructor(private readonly corrector: MatchCorrector) {}

  /** An event that was already voided stays so. */
  execute({ eventId, ...request }: EventRequest): Promise<void> {
    return this.corrector.apply(request, ({ state }) =>
      deleteEvent(state, eventId)
    )
  }
}
