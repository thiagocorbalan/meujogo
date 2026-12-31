import { findUnvoidedEvent } from "./find-unvoided-event.ts"
import { accepted, refused } from "./match-change.ts"
import { momentAt, secondTogether, staysIn, type Moment } from "./moment.ts"
import type {
  GoalEvent,
  MatchChange,
  MatchRefusal,
  MatchState,
  MatchStay,
} from "./types.ts"

export interface CompleteAssist {
  /** The `clientEventId` of the goal. */
  readonly goalEventId: string
  readonly assistPlayerId: string
}

type AssistedGoal = Pick<GoalEvent, "playerId" | "teamId" | "isPenalty">

type AssistedSecond =
  | { readonly accepted: true; readonly minuteS: number | null }
  | { readonly accepted: false; readonly refusal: MatchRefusal }

/** The second in which that player gave the pass to who scored, who was there in `scorerStays`. */
export function assistedSecond(
  { stays, assistsEnabled }: MatchState,
  { playerId, teamId, isPenalty }: AssistedGoal,
  {
    assistPlayerId,
    scorerStays,
    moment,
  }: {
    readonly assistPlayerId: string
    readonly scorerStays: readonly MatchStay[]
    /** Null when nobody knows the minute. */
    readonly moment: Moment | null
  }
): AssistedSecond {
  if (!assistsEnabled || isPenalty || assistPlayerId === playerId) {
    return { accepted: false, refusal: "assist_not_allowed" }
  }
  const own = staysIn(stays, assistPlayerId, moment)
  const [first] = own
  if (first && first.teamId !== teamId) {
    return { accepted: false, refusal: "assist_not_allowed" }
  }
  const minuteS = moment && secondTogether(moment, scorerStays, own)
  return !first || (moment && minuteS === null)
    ? { accepted: false, refusal: "player_not_on_field" }
    : { accepted: true, minuteS }
}

/** Also after the end of the match: who may do it is up to who calls. */
export function completeAssist(
  state: MatchState,
  { goalEventId, assistPlayerId }: CompleteAssist
): MatchChange {
  const goal = findUnvoidedEvent(state.events, goalEventId)
  if (!goal) return refused("unknown_event")
  if (goal.type !== "goal") return refused("assist_not_allowed")
  if (goal.relatedPlayerId === assistPlayerId) return accepted(state)
  if (goal.relatedPlayerId !== null) return refused("assist_already_set")

  const { minuteS, playerId, teamId } = goal
  const second = assistedSecond(state, goal, {
    assistPlayerId,
    scorerStays: state.stays.filter(
      (stay) => stay.playerId === playerId && stay.teamId === teamId
    ),
    moment: minuteS === null ? null : momentAt(state.clock, minuteS),
  })
  if (!second.accepted) return refused(second.refusal)
  const assisted = {
    ...goal,
    ...{ relatedPlayerId: assistPlayerId, minuteS: second.minuteS },
  }
  return accepted({
    ...state,
    events: state.events.map((event) => (event === goal ? assisted : event)),
  })
}
