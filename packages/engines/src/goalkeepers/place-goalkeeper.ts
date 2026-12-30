import type { FieldTeams } from "../field-teams.ts"
import { canKeepGoal, canTakeTheLine } from "./eligibility.ts"
import { hasRepeatedPerson } from "./people.ts"
import { refused } from "./refused.ts"
import type {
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
}

export function placeGoalkeeper({
  request,
  otherAssignments,
  match,
  players,
}: PlaceGoalkeeperInput): GoalkeeperPlaced | GoalkeeperRefused {
  if (hasRepeatedPerson([request, ...otherAssignments])) {
    return refused("player_repeated")
  }

  const player = players.find(({ id }) => id === request.playerId)
  if (!player || !canKeepGoal(player, request.slot, match)) {
    return refused("player_unavailable")
  }
  if (
    request.replacementId !== undefined &&
    !isValidReplacement(request.replacementId, player, players)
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
  replacementId: string,
  goalkeeper: SessionPlayer,
  players: readonly SessionPlayer[]
): boolean {
  const replacement = players.find(({ id }) => id === replacementId)
  return (
    goalkeeper.situation === "on_field" &&
    replacement !== undefined &&
    canTakeTheLine(replacement)
  )
}
