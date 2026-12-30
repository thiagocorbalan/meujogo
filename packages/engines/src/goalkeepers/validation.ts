import { hasRepeatedPerson } from "./people.ts"
import { findAssignment, includesSlot, isSlotOfMode } from "./slots.ts"
import type {
  FieldTeams,
  GoalkeeperAssignment,
  GoalkeeperMode,
  GoalkeeperSlot,
} from "./types.ts"

export function assertDifferentTeams({ teamAId, teamBId }: FieldTeams): void {
  if (teamAId === teamBId) {
    throw new RangeError(`a team cannot play against itself: ${teamAId}`)
  }
}

export function assertTeamsOfTheSession(
  match: FieldTeams,
  teamIds: readonly string[]
): void {
  assertDifferentTeams(match)
  for (const teamId of [match.teamAId, match.teamBId]) {
    if (!teamIds.includes(teamId)) {
      throw new RangeError(`team of the match is not in teamIds: ${teamId}`)
    }
  }
}

export function assertSlotsOfMode(
  assignments: readonly GoalkeeperAssignment[],
  mode: GoalkeeperMode
): void {
  if (!assignments.every(({ slot }) => isSlotOfMode(slot, mode))) {
    throw new RangeError(`an assignment has a slot that is not of mode ${mode}`)
  }
}

export function assertAssignments(
  assignments: readonly GoalkeeperAssignment[],
  slots: readonly GoalkeeperSlot[]
): void {
  if (!assignments.every(({ slot }) => includesSlot(slots, slot))) {
    throw new RangeError("an assignment has a slot of another mode or session")
  }
  assertOnePersonPerSlot(assignments)
}

function assertOnePersonPerSlot(
  assignments: readonly GoalkeeperAssignment[]
): void {
  if (
    assignments.some((one) => findAssignment(assignments, one.slot) !== one)
  ) {
    throw new RangeError("two assignments share a slot")
  }
  if (hasRepeatedPerson(assignments)) {
    throw new RangeError("a player has two places in assignments")
  }
}
