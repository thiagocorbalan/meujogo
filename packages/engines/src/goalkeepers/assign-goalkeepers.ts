import { assertTeamsOfTheSession, type FieldTeams } from "../field-teams.ts"
import { assertUniqueIds } from "../validation.ts"
import { placeGoalkeeper } from "./place-goalkeeper.ts"
import type {
  GoalkeeperPlaced,
  PlaceGoalkeeperInput,
} from "./place-goalkeeper.ts"
import { refused } from "./refused.ts"
import { findAssignment, goalkeeperSlots, includesSlot } from "./slots.ts"
import type {
  GoalkeeperAssignment,
  GoalkeeperMode,
  GoalkeeperRefused,
  GoalkeeperRequest,
  GoalkeeperSlot,
  SessionPlayer,
} from "./types.ts"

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

/** `slot` is the one of the refused request; `locked` refuses them all. */
export type AssignmentRefused =
  | { readonly accepted: false; readonly refusal: "locked" }
  | (GoalkeeperRefused & { readonly slot: GoalkeeperSlot })

export function assignGoalkeepers({
  mode,
  teamIds,
  match,
  players,
  requests,
  firstMatchStarted,
}: AssignGoalkeepersInput): GoalkeepersAssigned | AssignmentRefused {
  const slots = goalkeeperSlots(mode, teamIds)
  assertTeamsOfTheSession(match, teamIds)
  assertUniqueIds("players", players)

  if (firstMatchStarted) return { accepted: false, refusal: "locked" }

  const assignments: GoalkeeperAssignment[] = []
  for (const request of requests) {
    const placed = assignGoalkeeper(
      { request, otherAssignments: assignments, match, players },
      mode,
      slots
    )
    if (!placed.accepted) return { ...placed, slot: request.slot }
    assignments.push(placed.assignment)
  }
  return {
    accepted: true,
    assignments,
    missing: slots.filter((slot) => !findAssignment(assignments, slot)),
  }
}

function assignGoalkeeper(
  input: PlaceGoalkeeperInput,
  mode: GoalkeeperMode,
  slots: readonly GoalkeeperSlot[]
): GoalkeeperPlaced | GoalkeeperRefused {
  const { request, otherAssignments } = input
  if (mode === "none") return refused("mode_has_no_goalkeeper")
  if (!includesSlot(slots, request.slot)) return refused("unknown_slot")
  if (findAssignment(otherAssignments, request.slot)) {
    return refused("slot_taken")
  }
  const placed = placeGoalkeeper(input)
  if (placed.accepted && placed.leavesTeamOneShort) {
    return refused("replacement_required")
  }
  return placed
}
