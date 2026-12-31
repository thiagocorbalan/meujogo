import { assistedSecond } from "./assist.ts"
import { secondTogether, staysIn, type Moment } from "./moment.ts"
import { goalkeeperAgainst, lastToStart } from "./stays.ts"
import type {
  MatchEvent,
  MatchRefusal,
  MatchState,
  MatchStay,
  MissedPenaltyEvent,
} from "./types.ts"

interface NewEventAuthor {
  readonly clientEventId: string
  readonly playerId: string
}

export interface NewGoal extends NewEventAuthor {
  readonly type: "goal"
  readonly isPenalty: boolean
  readonly assistPlayerId?: string | null | undefined
}

export interface NewOwnGoal extends NewEventAuthor {
  readonly type: "own_goal"
}

export interface NewMissedPenalty extends NewEventAuthor {
  readonly type: "missed_penalty"
  readonly result: MissedPenaltyEvent["result"]
}

export type NewEvent = NewGoal | NewOwnGoal | NewMissedPenalty

export type NewEventResult =
  | { readonly accepted: true; readonly event: MatchEvent }
  | { readonly accepted: false; readonly refusal: MatchRefusal }

/**
 * The event as it is in that moment, with the team and the goalkeeper of then. `teamId` is
 * of the author when it is known, and `moment` is null when nobody knows the minute.
 */
export function eventAt(
  state: MatchState,
  created: NewEvent,
  moment: Moment | null,
  knownTeamId?: string
): NewEventResult {
  const { clientEventId, playerId } = created
  const { stays } = state
  const scorerStays =
    knownTeamId === undefined
      ? staysIn(stays, playerId, moment)
      : stays.filter(
          (stay) => stay.playerId === playerId && stay.teamId === knownTeamId
        )
  const teamId = scorerStays[0]?.teamId
  const alone = moment && secondTogether(moment, scorerStays)
  if (teamId === undefined || (moment && alone === null)) {
    return { accepted: false, refusal: "player_not_on_field" }
  }
  let minuteS = alone
  if (created.type === "goal" && created.assistPlayerId) {
    const { isPenalty, assistPlayerId } = created
    const second = assistedSecond(
      state,
      { playerId, teamId, isPenalty },
      { assistPlayerId, scorerStays, moment }
    )
    if (!second.accepted) return second
    minuteS = second.minuteS
  }
  const others = stays.filter((stay) => stay.playerId !== playerId)
  let goalkeeper = goalkeeperAgainst(others, teamId, minuteS)
  if (moment && (moment.saw === "all" || moment.saw === "later")) {
    const latest = latestGoalkeeperAgainst(others, teamId, moment)
    const second = latest && secondTogether(moment, scorerStays, [latest])
    if (created.type === "missed_penalty" && second != null) {
      goalkeeper = latest
      minuteS = second
    }
  }
  return {
    accepted: true,
    event: {
      ...{ clientEventId, minuteS, teamId, playerId, isVoided: false },
      ...detailsOf(created, goalkeeper?.playerId ?? null),
    },
  }
}

/** Who the device had in the goal, when the seconds since the start of a pause were one. */
function latestGoalkeeperAgainst(
  stays: readonly MatchStay[],
  teamId: string,
  { from, to }: Moment
): MatchStay | undefined {
  return lastToStart(
    stays.filter(
      (stay) =>
        stay.role === "goalkeeper" &&
        stay.teamId !== teamId &&
        stay.enteredAtS <= to &&
        (stay.leftAtS === null || stay.leftAtS >= from)
    )
  )
}

function detailsOf(created: NewEvent, goalkeeperId: string | null) {
  switch (created.type) {
    case "goal": {
      const { type, isPenalty, assistPlayerId = null } = created
      return { type, isPenalty, relatedPlayerId: assistPlayerId }
    }
    case "own_goal":
      return { type: created.type, relatedPlayerId: null }
    case "missed_penalty": {
      const { type, result } = created
      const relatedPlayerId = result === "saved" ? goalkeeperId : null
      return { type, result, relatedPlayerId }
    }
  }
}
