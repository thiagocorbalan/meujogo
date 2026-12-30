import { assertIntegerAtLeast } from "../draw/validation.ts"
import type { GoalkeeperMode } from "./types.ts"

const SIDES_OF_THE_FIELD = 2

export interface GoalkeeperLimitInput {
  readonly mode: GoalkeeperMode
  readonly maxTeams: number
}

/** How many goalkeepers can be confirmed, or null when there is no limit. */
export function goalkeeperLimit({
  mode,
  maxTeams,
}: GoalkeeperLimitInput): number | null {
  assertIntegerAtLeast("maxTeams", maxTeams, 2)
  switch (mode) {
    case "fixed":
      return SIDES_OF_THE_FIELD
    case "per_team":
      return maxTeams
    case "none":
      return null
  }
}
