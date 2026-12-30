import type { NewEvent } from "./new-event.ts"
import type { MatchEvent } from "./types.ts"

type Without<Key extends PropertyKey, Event> = Event extends unknown
  ? Omit<Event, Key>
  : never

/** Whether the correction leaves the event as it is. The assist counts only when it is said. */
export function isSameEvent(
  event: Without<"clientEventId" | "isVoided", MatchEvent>,
  corrected: Without<"clientEventId", NewEvent>
): boolean {
  if (event.playerId !== corrected.playerId) return false
  switch (corrected.type) {
    case "goal":
      return (
        event.type === "goal" &&
        event.isPenalty === corrected.isPenalty &&
        (corrected.assistPlayerId === undefined ||
          event.relatedPlayerId === corrected.assistPlayerId)
      )
    case "own_goal":
      return event.type === "own_goal"
    case "missed_penalty":
      return (
        event.type === "missed_penalty" && event.result === corrected.result
      )
  }
}
