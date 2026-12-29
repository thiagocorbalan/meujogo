import { costOfTotals, totalsOf } from "./team-totals.ts"
import type { DrawPlayer, DrawWeights } from "./types.ts"
import { assertPlayers, assertWeights } from "./validation.ts"

export const DEFAULT_DRAW_WEIGHTS: DrawWeights = Object.freeze({
  elo: 1,
  skill: 1,
  pace: 1,
  goals: 1,
  position: 1,
})

export function imbalanceCost(
  teams: readonly (readonly DrawPlayer[])[],
  weights: DrawWeights = DEFAULT_DRAW_WEIGHTS
): number {
  const playersPerTeam = teams[0]?.length ?? 0
  if (
    teams.length < 2 ||
    playersPerTeam < 1 ||
    teams.some((team) => team.length !== playersPerTeam)
  ) {
    throw new RangeError("the cost needs at least 2 teams of the same size")
  }
  assertPlayers(teams.flat())
  assertWeights(weights)
  return costOfTotals(teams.map(totalsOf), playersPerTeam, weights)
}
