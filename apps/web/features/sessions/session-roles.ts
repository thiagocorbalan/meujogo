import type { GroupRole } from "@meujogo/shared"

/** Who runs the game on the court. Only chooses what to show: the API decides who can write. */
export function isOperatorRole(role: GroupRole): boolean {
  return role !== "player"
}
