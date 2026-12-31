import type { FieldTeams } from "../field-teams.ts"
import { canKeepGoal, canLeaveTheLine, canTakeTheLine } from "./eligibility.ts"
import { hasRepeatedPerson } from "./people.ts"
import { refused } from "./refused.ts"
import { teamDefendedBy } from "./slots.ts"
import type {
  FreedGoalkeeper,
  GoalkeeperAssignment,
  GoalkeeperRefused,
  GoalkeeperRequest,
  SessionPlayer,
} from "./types.ts"

export interface GoalkeeperPlaced {
  readonly accepted: true
  readonly assignment: GoalkeeperAssignment
  /** A field player went to the goal and nobody took the line. */
  readonly leavesTeamOneShort: boolean
}

export interface PlaceGoalkeeperInput {
  readonly request: GoalkeeperRequest
  readonly otherAssignments: readonly GoalkeeperAssignment[]
  readonly match: FieldTeams
  readonly players: readonly SessionPlayer[]
  readonly freedForTheLine?: FreedGoalkeeper | undefined
}

export function placeGoalkeeper(
  input: PlaceGoalkeeperInput
): GoalkeeperPlaced | GoalkeeperRefused {
  const { request, otherAssignments, match, players } = input
  if (hasRepeatedPerson([request, ...otherAssignments])) {
    return refused("player_repeated")
  }

  const player = players.find(({ id }) => id === request.playerId)
  if (!player || !canKeepGoal(player, request.slot, match)) {
    return refused("player_unavailable")
  }
  if (
    request.replacementId !== undefined &&
    !isValidReplacement(input, player)
  ) {
    return refused("replacement_unavailable")
  }
  return {
    accepted: true,
    assignment: {
      ...request,
      isImprovised: player.situation !== "available_goalkeeper",
    },
    leavesTeamOneShort:
      player.situation === "on_field" && request.replacementId === undefined,
  }
}

function isValidReplacement(
  {
    request: { slot, replacementId },
    match,
    players,
    freedForTheLine: freed,
  }: PlaceGoalkeeperInput,
  goalkeeper: SessionPlayer
): boolean {
  const replacement = players.find(({ id }) => id === replacementId)
  if (!replacement) return false
  const leavesTheLine = goalkeeper.situation === "on_field"
  const isBackToTheLine =
    replacement.id === freed?.playerId &&
    canLeaveTheLine(replacement, slot, match)
  if (isBackToTheLine) return leavesTheLine || freed.isTeamShort
  return (
    leavesTheLine && canTakeTheLine(replacement, teamDefendedBy(slot, match))
  )
}
