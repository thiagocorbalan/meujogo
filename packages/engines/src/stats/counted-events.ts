import { isLineupEvent } from "../match/lineup.ts"
import type {
  GoalEvent,
  MatchEvent,
  MissedPenaltyEvent,
  OwnGoalEvent,
} from "../match/types.ts"

export type CountedEvent = GoalEvent | OwnGoalEvent | MissedPenaltyEvent

export function countedEvents(events: readonly MatchEvent[]): CountedEvent[] {
  return events.filter(
    (event): event is CountedEvent => !event.isVoided && !isLineupEvent(event)
  )
}
