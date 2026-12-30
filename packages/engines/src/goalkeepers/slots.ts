import { assertUniqueIds } from "../draw/validation.ts"
import type { GoalkeeperMode, GoalkeeperSlot } from "./types.ts"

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
