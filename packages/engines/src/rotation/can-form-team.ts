import { assertIntegerAtLeast } from "../validation.ts"

export interface CanFormTeamInput {
  readonly queuedPlayers: number
  readonly playersPerTeam: number
  readonly teamCount: number
  readonly maxTeams: number
}

export function canFormTeam({
  queuedPlayers,
  playersPerTeam,
  teamCount,
  maxTeams,
}: CanFormTeamInput): boolean {
  assertIntegerAtLeast("queuedPlayers", queuedPlayers, 0)
  assertIntegerAtLeast("playersPerTeam", playersPerTeam, 1)
  assertIntegerAtLeast("teamCount", teamCount, 2)
  assertIntegerAtLeast("maxTeams", maxTeams, 2)
  return queuedPlayers >= playersPerTeam && teamCount < maxTeams
}
