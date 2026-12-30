import { countTeams } from "@meujogo/engines"
import type { DrawPool } from "../domain/draw.js"
import { NotEnoughPlayersError } from "../domain/session-errors.js"
import type { SessionConfig } from "../domain/session.js"

export function requireTeamCount(
  { drawable }: DrawPool<unknown>,
  { fieldPlayersPerTeam, maxTeams }: SessionConfig
): number {
  const { teamCount, missingPlayers } = countTeams({
    fieldPlayers: drawable.length,
    playersPerTeam: fieldPlayersPerTeam,
    maxTeams,
  })
  if (missingPlayers > 0) throw new NotEnoughPlayersError(missingPlayers)
  return teamCount
}
