import type { GoalkeeperRequest } from "@meujogo/engines"
import type { Setup } from "./ports/setup-store.js"

type Slot = GoalkeeperRequest["slot"]

/** The goalkeepers have no order, and each goal has one at most. */
export function isSameSetup(one: Setup, other: Setup): boolean {
  return (
    one.firstMatch.teamAId === other.firstMatch.teamAId &&
    one.firstMatch.teamBId === other.firstMatch.teamBId &&
    one.goalkeepers.length === other.goalkeepers.length &&
    one.goalkeepers.every((goalkeeper) =>
      other.goalkeepers.some((candidate) =>
        isSameGoalkeeper(goalkeeper, candidate)
      )
    )
  )
}

function isSameGoalkeeper(
  one: GoalkeeperRequest,
  other: GoalkeeperRequest
): boolean {
  return (
    isSameSlot(one.slot, other.slot) &&
    one.playerId === other.playerId &&
    one.replacementId === other.replacementId
  )
}

export function isSameSlot(one: Slot, other: Slot): boolean {
  if ("side" in one) return "side" in other && one.side === other.side
  return "teamId" in other && one.teamId === other.teamId
}
