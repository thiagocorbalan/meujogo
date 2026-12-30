import { areSizesClose } from "./team-sizes.ts"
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
  const sizes = teams.map((team) => team.length)
  if (teams.length < 2 || Math.min(...sizes) < 1 || !areSizesClose(sizes)) {
    throw new RangeError(
      "the cost needs at least 2 teams with sizes at most 1 apart"
    )
  }
  const players = teams.flat()
  assertPlayers(players)
  assertWeights(weights)
  return costOfTotals(
    teams.map(totalsOf),
    players.length / teams.length,
    weights
  )
}
