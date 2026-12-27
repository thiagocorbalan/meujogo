import { NearDivisions } from "./near-divisions.ts"
import type { SeededRandom } from "./seeded-random.ts"
import {
  addShare,
  costOfTotals,
  emptyTotals,
  replaceShare,
  shareOf,
  type TeamTotals,
} from "./team-totals.ts"
import type { DrawPlayer, DrawWeights } from "./types.ts"

// Limits on work, not time: a clock would make the draw depend on the machine.
// Large draws run out of steps; small ones settle long before, by restarts.
const MAX_STEPS = 1_500_000
const MAX_RESTARTS = 1_000
// Below this, two costs differ only by floating-point rounding.
const COST_ROUNDING = 1e-9

interface Search {
  readonly shares: readonly TeamTotals[]
  readonly teamCount: number
  readonly playersPerTeam: number
  readonly weights: DrawWeights
  readonly near: NearDivisions
  stepsLeft: number
}

/**
 * Restarts from random divisions and swaps players between teams while the cost
 * drops, then picks one of the divisions seen close to the lowest cost.
 */
export function balancedDivision<P extends DrawPlayer>(
  players: readonly P[],
  teamCount: number,
  weights: DrawWeights,
  random: SeededRandom
): P[][] {
  const search: Search = {
    shares: players.map(shareOf),
    teamCount,
    playersPerTeam: players.length / teamCount,
    weights,
    near: new NearDivisions(COST_ROUNDING),
    stepsLeft: MAX_STEPS,
  }
  const evenTeams = players.map((_, index) => index % teamCount)
  for (
    let restart = 0;
    restart < MAX_RESTARTS && search.stepsLeft > 0;
    restart++
  ) {
    descend(search, random.shuffle(evenTeams))
  }

  const divisions = search.near.divisions()
  const teamOf = divisions[random.below(divisions.length)]
  const teams: P[][] = Array.from({ length: teamCount }, () => [])
  players.forEach((player, index) => teams[teamOf[index]].push(player))
  return random.shuffle(teams)
}

/** Swaps in place until no single swap lowers the cost or the steps run out. */
function descend(search: Search, teamOf: number[]): void {
  const { shares, teamCount } = search
  const totals = Array.from({ length: teamCount }, emptyTotals)
  shares.forEach((share, index) => addShare(totals[teamOf[index]], share))
  search.stepsLeft -= shares.length
  let cost = evaluate(search, totals, teamOf)

  let improved = true
  while (improved) {
    improved = false
    for (let one = 0; one < shares.length; one++) {
      for (let other = one + 1; other < shares.length; other++) {
        if (teamOf[one] === teamOf[other]) continue
        if (search.stepsLeft <= 0) return
        swap(shares, totals, teamOf, one, other)
        const swappedCost = evaluate(search, totals, teamOf)
        if (swappedCost < cost - COST_ROUNDING) {
          cost = swappedCost
          improved = true
        } else {
          swap(shares, totals, teamOf, one, other)
        }
      }
    }
  }
}

function evaluate(
  search: Search,
  totals: readonly TeamTotals[],
  teamOf: readonly number[]
): number {
  const cost = costOfTotals(totals, search.playersPerTeam, search.weights)
  search.stepsLeft -= search.teamCount
  if (search.near.accepts(cost)) {
    search.near.add(cost, teamOf)
    search.stepsLeft -= teamOf.length
  }
  return cost
}

function swap(
  shares: readonly TeamTotals[],
  totals: readonly TeamTotals[],
  teamOf: number[],
  one: number,
  other: number
): void {
  const teamOfOne = teamOf[one]
  const teamOfOther = teamOf[other]
  replaceShare(totals[teamOfOne], shares[one], shares[other])
  replaceShare(totals[teamOfOther], shares[other], shares[one])
  teamOf[one] = teamOfOther
  teamOf[other] = teamOfOne
}
