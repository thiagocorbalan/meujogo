import { assistRefusal } from "./assist.ts"
import { isPossiblePlayedSecond } from "./change-clock.ts"
import { accepted, refused } from "./match-change.ts"
import { playedSeconds } from "./played-seconds.ts"
import { goalkeeperAgainst, stayAt } from "./stays.ts"
import type {
  MatchChange,
  MatchEvent,
  MatchState,
  MissedPenaltyEvent,
} from "./types.ts"

interface NewEvent {
  readonly clientEventId: string
  /** The played time on the device when it happened. */
  readonly playedS: number
  readonly playerId: string
}

export interface RecordGoal extends NewEvent {
  readonly type: "goal"
  readonly isPenalty: boolean
  readonly assistPlayerId?: string | undefined
}

export interface RecordOwnGoal extends NewEvent {
  readonly type: "own_goal"
}

export interface RecordMissedPenalty extends NewEvent {
  readonly type: "missed_penalty"
  readonly result: MissedPenaltyEvent["result"]
}

export type RecordEvent = RecordGoal | RecordOwnGoal | RecordMissedPenalty

/** Already recorded, even if voided since then, the first one stays. */
export function recordEvent(
  state: MatchState,
  command: RecordEvent,
  now: number
): MatchChange {
  const { events, clock, stays } = state
  const { clientEventId, playedS, playerId } = command
  if (events.some((event) => event.clientEventId === clientEventId)) {
    return accepted(state)
  }
  if (clock.endedAt !== null) return refused("match_not_running")
  if (!isPossiblePlayedSecond(clock, playedS, now)) {
    return refused("impossible_played_second")
  }

  // Of a device that is ahead, so that no event comes after the end of the match.
  const minuteS = Math.min(playedS, playedSeconds(clock, now))
  const stay = stayAt(stays, playerId, minuteS)
  if (!stay) return refused("player_not_on_field")
  const { teamId } = stay

  if (command.type === "goal" && command.assistPlayerId !== undefined) {
    const { isPenalty, assistPlayerId } = command
    const goal = { playerId, teamId, isPenalty, minuteS }
    const refusal = assistRefusal(state, goal, assistPlayerId)
    if (refusal) return refused(refusal)
  }
  return accepted({
    ...state,
    events: [...events, eventOf(command, { teamId, minuteS }, state)],
  })
}

function eventOf(
  command: RecordEvent,
  { teamId, minuteS }: { readonly teamId: string; readonly minuteS: number },
  { stays }: MatchState
): MatchEvent {
  const { clientEventId, playerId } = command
  const recorded = { clientEventId, minuteS, teamId, playerId, isVoided: false }
  switch (command.type) {
    case "goal": {
      const { type, isPenalty, assistPlayerId = null } = command
      return { ...recorded, type, isPenalty, relatedPlayerId: assistPlayerId }
    }
    case "own_goal":
      return { ...recorded, type: command.type, relatedPlayerId: null }
    case "missed_penalty": {
      const { type, result } = command
      const goalkeeper =
        result === "saved" ? goalkeeperAgainst(stays, teamId, minuteS) : null
      return {
        ...recorded,
        type,
        result,
        relatedPlayerId: goalkeeper?.playerId ?? null,
      }
    }
  }
}
