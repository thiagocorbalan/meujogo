import { assertIntegerAtLeast } from "../validation.ts"

export interface CountTeamsInput {
  readonly fieldPlayers: number
  readonly playersPerTeam: number
  readonly maxTeams: number
}

export interface TeamCount {
  /** Below 2 the draw is unavailable, and `missingPlayers` says by how many. */
  teamCount: number
  missingPlayers: number
}

export function countTeams({
  fieldPlayers,
  playersPerTeam,
  maxTeams,
}: CountTeamsInput): TeamCount {
  assertIntegerAtLeast("fieldPlayers", fieldPlayers, 0)
  assertIntegerAtLeast("playersPerTeam", playersPerTeam, 1)
  assertIntegerAtLeast("maxTeams", maxTeams, 2)
  return {
    teamCount: Math.min(maxTeams, Math.floor(fieldPlayers / playersPerTeam)),
    missingPlayers: Math.max(0, 2 * playersPerTeam - fieldPlayers),
  }
}
