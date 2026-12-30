import type { VenueRef } from "./venue-vests.js"

export const OPEN_GAMES = Symbol("OpenGames")

/**
 * The games of a group that have not ended. Call it when the write returns, and
 * only if something that the games show changed. It locks nothing, waits for the
 * outermost transaction to commit, and never fails the caller.
 */
export interface OpenGames {
  /** Once, no matter how many players changed. */
  playersChanged(groupId: string): void
  venueChanged(venue: VenueRef): void
}
