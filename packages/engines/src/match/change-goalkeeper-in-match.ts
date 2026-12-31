import type { FieldTeams } from "../field-teams.ts"
import { changeGoalkeeper } from "../goalkeepers/change-goalkeeper.ts"
import { teamDefendedBy } from "../goalkeepers/slots.ts"
import type {
  GoalkeeperAssignment,
  GoalkeeperMode,
  GoalkeeperRefused,
  GoalkeeperSlot,
} from "../goalkeepers/types.ts"
import {
  changeLineup,
  type LineupChange,
  type NewLineupEvent,
} from "./change-lineup.ts"
import { enterField, leaveField } from "./lineup.ts"
import { sessionPlayerOf } from "./session-player-of.ts"
import type { MatchSquad } from "./squad.ts"
import type {
  MatchChange,
  MatchRefusal,
  MatchState,
  MatchStay,
} from "./types.ts"

export interface ChangeGoalkeeperInMatch extends NewLineupEvent {
  readonly type: "goalkeeper_change"
  readonly slot: GoalkeeperSlot
  /** Omitted when the goal is empty. */
  readonly outPlayerId?: string | undefined
  readonly inPlayerId: string
  /**
   * Who takes the line when a field player goes to the goal: also `outPlayerId` or who had
   * left the field, if of the team. When the line has a place, `outPlayerId` whoever goes
   * to the goal.
   */
  readonly replacementPlayerId?: string | undefined
  readonly squad: MatchSquad
}

export const GOALKEEPER_REFUSALS: Readonly<
  Record<GoalkeeperRefused["refusal"], MatchRefusal>
> = {
  mode_has_no_goalkeeper: "unknown_slot",
  unknown_slot: "unknown_slot",
  slot_taken: "second_goalkeeper",
  player_repeated: "player_not_available",
  player_unavailable: "player_not_available",
  replacement_required: "player_not_available",
  replacement_unavailable: "player_not_available",
}

export function changeGoalkeeperInMatch(
  state: MatchState,
  command: ChangeGoalkeeperInMatch,
  now: number
): MatchChange {
  return changeLineup(state, command, now, (second) =>
    changeAt(state, command, second)
  )
}

function changeAt(
  { stays, teams }: MatchState,
  command: ChangeGoalkeeperInMatch,
  second: number
): LineupChange {
  const { slot, outPlayerId, inPlayerId, replacementPlayerId, squad } = command
  const mode = squad.goalkeeperMode
  const teamId = teamDefendedBy(slot, teams)
  if (teamId === undefined) return { accepted: false, refusal: "unknown_slot" }

  const assignments = assignmentsOf(stays, teams, mode)
  if (outPlayerId !== undefined && !isInGoal(stays, outPlayerId, teamId)) {
    const isEmpty = !stays.some((stay) => isGoalkeeperOf(stay, teamId))
    const refusal = isEmpty ? "player_not_on_field" : "second_goalkeeper"
    return { accepted: false, refusal }
  }
  const people = [inPlayerId, replacementPlayerId, outPlayerId].filter(
    (playerId) => playerId !== undefined
  )
  const outcome = changeGoalkeeper({
    ...{ mode, assignments, slot, outPlayerId, inPlayerId },
    teamIds: [teams.teamAId, teams.teamBId],
    match: teams,
    players: [...new Set(people)].map((playerId) =>
      sessionPlayerOf(playerId, squad, { teams, stays })
    ),
    replacementId: replacementPlayerId,
    freedForTheLine:
      outPlayerId === undefined
        ? undefined
        : {
            playerId: outPlayerId,
            isTeamShort: lineSizeOf(stays, teamId) < squad.playersPerTeam,
          },
  })
  if (!outcome.accepted) {
    return { accepted: false, refusal: GOALKEEPER_REFUSALS[outcome.refusal] }
  }

  const leaving = [outPlayerId, inPlayerId].filter((id) => id !== undefined)
  const remaining = leaving.reduce<readonly MatchStay[]>(
    (left, playerId) => leaveField(left, playerId, second),
    stays
  )
  const inGoal = enterField(remaining, {
    ...{ playerId: inPlayerId, teamId, role: "goalkeeper", second },
  })
  return {
    accepted: true,
    event: {
      type: "goalkeeper_change",
      clientEventId: command.clientEventId,
      minuteS: second,
      teamId,
      slot,
      playerId: inPlayerId,
      relatedPlayerId: outPlayerId ?? null,
      replacementPlayerId: replacementPlayerId ?? null,
      isBetweenMatches: false,
      isVoided: false,
    },
    stays:
      replacementPlayerId === undefined
        ? inGoal
        : enterField(inGoal, {
            ...{ playerId: replacementPlayerId, teamId, role: "outfield" },
            second,
          }),
  }
}

function lineSizeOf(stays: readonly MatchStay[], teamId: string): number {
  return stays.filter(
    (stay) =>
      stay.role === "outfield" &&
      stay.teamId === teamId &&
      stay.leftAtS === null
  ).length
}

function isGoalkeeperOf(stay: MatchStay, teamId: string): boolean {
  return (
    stay.role === "goalkeeper" &&
    stay.teamId === teamId &&
    stay.leftAtS === null
  )
}

function isInGoal(
  stays: readonly MatchStay[],
  playerId: string,
  teamId: string
): boolean {
  return stays.some(
    (stay) => stay.playerId === playerId && isGoalkeeperOf(stay, teamId)
  )
}

function assignmentsOf(
  stays: readonly MatchStay[],
  { teamAId, teamBId }: FieldTeams,
  mode: GoalkeeperMode
): GoalkeeperAssignment[] {
  if (mode === "none") return []
  const slots = [
    { teamId: teamAId, side: "a" },
    { teamId: teamBId, side: "b" },
  ] as const
  return slots.flatMap(({ teamId, side }) => {
    const goalkeeper = stays.find((stay) => isGoalkeeperOf(stay, teamId))
    if (!goalkeeper) return []
    const slot = mode === "fixed" ? { side } : { teamId }
    return [{ slot, playerId: goalkeeper.playerId, isImprovised: false }]
  })
}
