import { assertUniqueIds } from "../draw/validation.ts"
import { placeGoalkeeper } from "./place-goalkeeper.ts"
import { refused } from "./refused.ts"
import { findAssignment, goalkeeperSlots, isSameSlot } from "./slots.ts"
import type {
  FieldTeams,
  GoalkeeperAssignment,
  GoalkeeperMode,
  GoalkeeperRefused,
  GoalkeeperRequest,
  GoalkeeperSlot,
  SessionPlayer,
} from "./types.ts"
import { assertTeamsOfTheSession } from "./validation.ts"

export interface AssignGoalkeepersInput {
  readonly mode: GoalkeeperMode
  readonly teamIds: readonly string[]
  readonly match: FieldTeams
  readonly players: readonly SessionPlayer[]
  readonly requests: readonly GoalkeeperRequest[]
  readonly firstMatchStarted: boolean
}

export interface GoalkeepersAssigned {
  readonly accepted: true
  readonly assignments: GoalkeeperAssignment[]
  /** Slots without a goalkeeper: a warning, never a refusal. */
  readonly missing: GoalkeeperSlot[]
}

export function assignGoalkeepers({
  mode,
  teamIds,
  match,
  players,
  requests,
  firstMatchStarted,
}: AssignGoalkeepersInput): GoalkeepersAssigned | GoalkeeperRefused {
  const slots = goalkeeperSlots(mode, teamIds)
  assertTeamsOfTheSession(match, teamIds)
  assertUniqueIds("players", players)

  if (firstMatchStarted) return refused("locked")
  if (mode === "none" && requests.length > 0) {
    return refused("mode_has_no_goalkeeper")
  }

  const assignments: GoalkeeperAssignment[] = []
  for (const request of requests) {
    if (!slots.some((slot) => isSameSlot(slot, request.slot))) {
      return refused("unknown_slot")
    }
    if (findAssignment(assignments, request.slot)) return refused("slot_taken")
    const placed = placeGoalkeeper({
      request,
      otherAssignments: assignments,
      match,
      players,
    })
    if (!placed.accepted) return placed
    if (leavesTheLineShort(placed.assignment, players)) {
      return refused("replacement_required")
    }
    assignments.push(placed.assignment)
  }
  return {
    accepted: true,
    assignments,
    missing: slots.filter((slot) => !findAssignment(assignments, slot)),
  }
}

function leavesTheLineShort(
  { playerId, replacementId }: GoalkeeperAssignment,
  players: readonly SessionPlayer[]
): boolean {
  return (
    replacementId === undefined &&
    players.some(
      ({ id, situation }) => id === playerId && situation === "on_field"
    )
  )
}
