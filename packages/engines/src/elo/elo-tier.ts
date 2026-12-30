import type { EloTier, TierCuts } from "./types.ts"
import { assertFiniteElo, assertTierCuts } from "./validation.ts"

export const DEFAULT_TIER_CUTS: TierCuts = Object.freeze({
  silver: 1150,
  gold: 1250,
  diamond: 1350,
})

export function eloTier(
  elo: number,
  cuts: TierCuts = DEFAULT_TIER_CUTS
): EloTier {
  assertFiniteElo("elo", elo)
  assertTierCuts(cuts)
  if (elo >= cuts.diamond) return "diamond"
  if (elo >= cuts.gold) return "gold"
  if (elo >= cuts.silver) return "silver"
  return "bronze"
}
