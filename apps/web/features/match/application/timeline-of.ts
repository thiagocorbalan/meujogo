import type { MatchEvent } from "@meujogo/shared"

/** From the newest to the oldest by the time of the match, with the ones of no known minute at the end. */
export function timelineOf(events: readonly MatchEvent[]): MatchEvent[] {
  return [...events].reverse().sort((one, other) => (other.minuteS ?? -1) - (one.minuteS ?? -1))
}
