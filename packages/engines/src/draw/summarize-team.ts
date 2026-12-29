import { totalsOf } from "./team-totals.ts"
import type { DrawPlayer, TeamSummary } from "./types.ts"
import { assertPlayers } from "./validation.ts"

export function summarizeTeam(players: readonly DrawPlayer[]): TeamSummary {
  assertPlayers(players)
  const { elo, goals, defense, midfield, attack, skill, pace } =
    totalsOf(players)
  return {
    averageElo: players.length === 0 ? 0 : elo / players.length,
    goalsPerMatch: goals,
    positions: { defense, midfield, attack },
    skill,
    pace,
  }
}
