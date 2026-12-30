import { countTeams } from "@meujogo/engines"
import type { DrawPool, PossibleTeams } from "../domain/draw.js"
import type { SessionConfig } from "../domain/session.js"

export function countPoolTeams(
  { drawable }: DrawPool<unknown>,
  { fieldPlayersPerTeam, maxTeams }: SessionConfig
): PossibleTeams {
  return countTeams({
    fieldPlayers: drawable.length,
    playersPerTeam: fieldPlayersPerTeam,
    maxTeams,
  })
}
