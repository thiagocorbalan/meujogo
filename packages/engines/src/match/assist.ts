import { accepted, refused } from "./match-change.ts"
import { secondOnField, staysOnClock } from "./second-on-field.ts"
import { stayAt } from "./stays.ts"
import type {
  GoalEvent,
  MatchChange,
  MatchRefusal,
  MatchState,
} from "./types.ts"
import { findUnvoidedEvent } from "./find-unvoided-event.ts"

export interface CompleteAssist {
  /** The `clientEventId` of the goal. */
  readonly goalEventId: string
  readonly assistPlayerId: string
}

type AssistedGoal = Pick<
  GoalEvent,
  "playerId" | "teamId" | "isPenalty" | "minuteS"
>

/** `null` when that player can have given the pass. */
export function assistRefusal(
  { stays, assistsEnabled }: MatchState,
  { playerId, teamId, isPenalty, minuteS }: AssistedGoal,
  assistPlayerId: string
): MatchRefusal | null {
  if (!assistsEnabled || isPenalty || assistPlayerId === playerId) {
    return "assist_not_allowed"
  }
  const stay = stayAt(stays, assistPlayerId, minuteS)
  if (!stay) return "player_not_on_field"
  return stay.teamId === teamId ? null : "assist_not_allowed"
}

/** Also after the end of the match: who may do it is up to who calls. */
export function completeAssist(
  state: MatchState,
  { goalEventId, assistPlayerId }: CompleteAssist,
  now: number
): MatchChange {
  const goal = findUnvoidedEvent(state.events, goalEventId)
  if (!goal) return refused("unknown_event")
  if (goal.type !== "goal") return refused("assist_not_allowed")
  if (goal.relatedPlayerId === assistPlayerId) return accepted(state)
  if (goal.relatedPlayerId !== null) return refused("assist_already_set")

  const minuteS = secondOnField(goal.minuteS, state.clock, now)
  const stays = staysOnClock(state.stays, state.clock, now)
  const lineup = { ...state, stays }
  const refusal = assistRefusal(lineup, { ...goal, minuteS }, assistPlayerId)
  if (refusal) return refused(refusal)
  const assisted = { ...goal, relatedPlayerId: assistPlayerId }
  return accepted({
    ...state,
    events: state.events.map((event) => (event === goal ? assisted : event)),
  })
}
