import { hasRepeatedPerson } from "./people.ts"
import { findAssignment, includesSlot, isSlotOfMode } from "./slots.ts"
import type {
  GoalkeeperAssignment,
  GoalkeeperMode,
  GoalkeeperSlot,
} from "./types.ts"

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
