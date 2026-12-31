import type { FieldTeams } from "../field-teams.ts"
import { assertUniqueIds } from "../validation.ts"
import type {
  GoalkeeperAssignment,
  GoalkeeperMode,
  GoalkeeperSlot,
} from "./types.ts"

export function goalkeeperSlots(
  mode: GoalkeeperMode,
  teamIds: readonly string[]
): GoalkeeperSlot[] {
  assertUniqueIds(
    "teamIds",
    teamIds.map((id) => ({ id }))
  )
  switch (mode) {
    case "fixed":
      return [{ side: "a" }, { side: "b" }]
    case "per_team":
      return teamIds.map((teamId) => ({ teamId }))
    case "none":
      return []
  }
}

export function isSameSlot(
  one: GoalkeeperSlot,
  other: GoalkeeperSlot
): boolean {
  if ("side" in one) return "side" in other && one.side === other.side
  return "teamId" in other && one.teamId === other.teamId
}

export function isSlotOfMode(
  slot: GoalkeeperSlot,
  mode: GoalkeeperMode
): boolean {
  switch (mode) {
    case "fixed":
      return "side" in slot
    case "per_team":
      return "teamId" in slot
    case "none":
      return false
  }
}

export function includesSlot(
  slots: readonly GoalkeeperSlot[],
  slot: GoalkeeperSlot
): boolean {
  return slots.some((known) => isSameSlot(known, slot))
}

export function findAssignment(
  assignments: readonly GoalkeeperAssignment[],
  slot: GoalkeeperSlot
): GoalkeeperAssignment | undefined {
  return assignments.find((assignment) => isSameSlot(assignment.slot, slot))
}

/** The team the slot defends in this match, if it is playing. */
export function teamDefendedBy(
  slot: GoalkeeperSlot,
  { teamAId, teamBId }: FieldTeams
): string | undefined {
  if ("side" in slot) return slot.side === "a" ? teamAId : teamBId
  return [teamAId, teamBId].find((teamId) => teamId === slot.teamId)
}
