import {
  changeLineup,
  type LineupChange,
  type NewLineupEvent,
} from "./change-lineup.ts"
import { enterField, leaveField, openStayOf } from "./lineup.ts"
import { findInSquad, originOf, type Squad } from "./squad.ts"
import type {
  InjuryEvent,
  LineupEvent,
  MatchChange,
  MatchRefusal,
  MatchState,
  MatchStay,
  SubstitutionEvent,
} from "./types.ts"

interface Leaving extends NewLineupEvent {
  readonly outPlayerId: string
  readonly squad: Squad
}

export interface Substitute extends Leaving {
  readonly type: "substitution"
  readonly inPlayerId: string
  readonly reason: SubstitutionEvent["reason"]
  readonly isTemporary: boolean
}

export interface Injure extends Leaving {
  readonly type: "injury"
  /** Without it, the team is one short. */
  readonly inPlayerId?: string | undefined
}

export function substitute(
  state: MatchState,
  command: Substitute | Injure,
  now: number
): MatchChange {
  return changeLineup(state, command, now, (second) =>
    exchangeAt(state, command, second)
  )
}

function exchangeAt(
  state: MatchState,
  command: Substitute | Injure,
  second: number
): LineupChange {
  const { outPlayerId, inPlayerId } = command
  const leaving = openStayOf(state.stays, outPlayerId)
  const refusal = leaving
    ? refusalOf(state, command, leaving)
    : "player_not_on_field"
  if (!leaving || refusal) {
    return { accepted: false, refusal: refusal ?? "player_not_on_field" }
  }
  const { teamId } = leaving
  const remaining = leaveField(state.stays, outPlayerId, second)
  return {
    accepted: true,
    event: eventOf(command, teamId, second),
    stays:
      inPlayerId === undefined
        ? remaining
        : enterField(remaining, {
            ...{ playerId: inPlayerId, teamId, role: "outfield", second },
          }),
  }
}

function refusalOf(
  { stays, teams }: MatchState,
  command: Substitute | Injure,
  leaving: MatchStay
): MatchRefusal | null {
  const { inPlayerId, outPlayerId, squad } = command
  if (inPlayerId === undefined) return null
  // The goal has a change of its own.
  if (leaving.role === "goalkeeper") return "second_goalkeeper"
  const origin = originOf(squad, inPlayerId, teams)
  if (!origin || openStayOf(stays, inPlayerId)) return "player_not_available"
  if (origin.from === "goalkeepers") return "second_goalkeeper"
  const isPermanent = command.type === "substitution" && !command.isTemporary
  if (origin.from === "team_on_field") {
    if (origin.teamId !== leaving.teamId) return "player_not_available"
    return isPermanent ? "returns_only_for_the_match" : null
  }
  const ownTeamId = findInSquad(squad.players, outPlayerId)?.teamId
  // The place in the team is of who left before, and not of the guest.
  return isPermanent && ownTeamId !== leaving.teamId
    ? "guest_only_for_the_match"
    : null
}

function eventOf(
  command: Substitute | Injure,
  teamId: string,
  minuteS: number
): LineupEvent {
  const { clientEventId, outPlayerId: playerId } = command
  const recorded = { clientEventId, minuteS, teamId, playerId, isVoided: false }
  if (command.type === "injury") {
    const { type, inPlayerId = null } = command
    const injury: InjuryEvent = {
      ...recorded,
      ...{ type, relatedPlayerId: inPlayerId },
    }
    return injury
  }
  const { type, inPlayerId: relatedPlayerId, reason, isTemporary } = command
  return { ...recorded, type, relatedPlayerId, reason, isTemporary }
}
