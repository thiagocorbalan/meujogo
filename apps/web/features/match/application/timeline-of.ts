import type { MatchEvent } from "@meujogo/shared"

/** By the time of the match, with the ones of no known minute at the end. A corrected event is the last to be recorded. */
export function chronological(events: readonly MatchEvent[]): MatchEvent[] {
  return [...events].sort((one, other) => (one.minuteS ?? Number.MAX_VALUE) - (other.minuteS ?? Number.MAX_VALUE))
}

/** From the newest to the oldest by the time of the match, with the ones of no known minute at the end. */
export function timelineOf(events: readonly MatchEvent[]): MatchEvent[] {
  return [...events].reverse().sort((one, other) => (other.minuteS ?? -1) - (one.minuteS ?? -1))
}
