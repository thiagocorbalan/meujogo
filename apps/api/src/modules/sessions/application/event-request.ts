import type { MatchRef } from "./ports/match-store.js"

/** What an account asks about an event that the match already has. */
export interface EventRequest extends MatchRef {
  readonly userId: string
  readonly eventId: string
}
