import { assistRefusal } from "./assist.ts"
import { secondOnField, staysOnClock } from "./second-on-field.ts"
import { goalkeeperAgainst, stayAt } from "./stays.ts"
import type {
  MatchEvent,
  MatchRefusal,
  MatchState,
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

/** The event as it is in that minute, with the team and the goalkeeper of then. */
export function eventAt(
  received: MatchState,
  created: NewEvent,
  minuteS: number | null,
  now: number
): NewEventResult {
  const { clock } = received
  const stays = staysOnClock(received.stays, clock, now)
  const state = { ...received, stays }
  const second = secondOnField(minuteS, clock, now)
  const stay = stayAt(stays, created.playerId, second)
  if (!stay) return { accepted: false, refusal: "player_not_on_field" }

  const { teamId } = stay
  const refusal = newAssistRefusal(state, created, { teamId, second })
  if (refusal) return { accepted: false, refusal }
  const { clientEventId, playerId } = created
  const goalkeeper = goalkeeperAgainst(stays, teamId, second)
  return {
    accepted: true,
    event: {
      ...{ clientEventId, minuteS, teamId, playerId, isVoided: false },
      ...detailsOf(created, goalkeeper?.playerId ?? null),
    },
  }
}

/** `null` also when the event brings no assist. */
function newAssistRefusal(
  state: MatchState,
  created: NewEvent,
  {
    teamId,
    second,
  }: { readonly teamId: string; readonly second: number | null }
): MatchRefusal | null {
  if (created.type !== "goal" || !created.assistPlayerId) return null
  const { playerId, isPenalty, assistPlayerId } = created
  const scored = { playerId, isPenalty, teamId, minuteS: second }
  return assistRefusal(state, scored, assistPlayerId)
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
