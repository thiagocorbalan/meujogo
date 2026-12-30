import { canKeepGoal, canTakeTheLine, peopleIn } from "./eligibility.ts"
import type {
  FieldTeams,
  GoalkeeperAssignment,
  GoalkeeperRefused,
  GoalkeeperRequest,
  SessionPlayer,
} from "./types.ts"
import { refused } from "./refused.ts"

export interface GoalkeeperPlaced {
  readonly accepted: true
  readonly assignment: GoalkeeperAssignment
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
  const people = peopleIn([request, ...otherAssignments])
  if (new Set(people).size < people.length) return refused("player_repeated")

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
