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
const MAX_STEPS = 12_000_000
const MAX_RESTARTS = 32
// A few random swaps leave a settled division without losing what it got right.
const NUDGES_PER_RESTART = 60
const SWAPS_PER_NUDGE = 2
// Below this, two costs differ only by rounding. It assumes a highest weight of 1.
const COST_ROUNDING = 1e-9

interface Search {
  readonly shares: readonly TeamTotals[]
  readonly teamCount: number
  readonly averageTeamSize: number
  readonly weights: DrawWeights
  readonly near: NearDivisions
  stepsLeft: number
}

/**
 * Starts from random divisions and swaps players between teams while the cost
 * drops, nudging each result to try again nearby. Then picks one of the
 * divisions seen close to the lowest cost, never the avoided one.
 */
export function balancedDivision<P extends DrawPlayer>(
  players: readonly P[],
  teamCount: number,
  weights: DrawWeights,
  random: SeededRandom,
  avoided?: readonly number[]
): P[][] {
  const shares = players.map(shareOf)
  const averageTeamSize = players.length / teamCount
  const searchWeights = withHighestAtOne(weights)
  const search: Search = {
    shares,
    teamCount,
    averageTeamSize,
    weights: searchWeights,
    near: new NearDivisions(
      COST_ROUNDING,
      avoided && {
        cost: costOfTotals(
          totalsByTeam(shares, avoided, teamCount),
          averageTeamSize,
          searchWeights
        ),
        teamOf: avoided,
      }
    ),
    stepsLeft: MAX_STEPS,
  }
  const teamsInTurns = players.map((_, index) => index % teamCount)
  for (
    let restart = 0;
    restart < MAX_RESTARTS && search.stepsLeft > 0;
    restart++
  ) {
    let settled = random.shuffle(teamsInTurns)
    let lowest = descend(search, settled)
    for (
      let nudge = 0;
      nudge < NUDGES_PER_RESTART && search.stepsLeft > 0;
      nudge++
    ) {
      const nudged = [...settled]
      for (let count = 0; count < SWAPS_PER_NUDGE; count++) {
        swapAtRandom(nudged, random)
      }
      const cost = descend(search, nudged)
      if (cost <= lowest) {
        settled = nudged
        lowest = cost
      }
    }
  }

  const divisions = search.near.divisions()
  const teamOf = divisions[random.below(divisions.length)]
  const teams: P[][] = Array.from({ length: teamCount }, () => [])
  players.forEach((player, index) => teams[teamOf[index]].push(player))
  return random.shuffle(teams)
}

/** Scaling every weight alike changes no choice, only the size of the cost. */
function withHighestAtOne(weights: DrawWeights): DrawWeights {
  const { elo, skill, pace, goals, position } = weights
  const highest = Math.max(elo, skill, pace, goals, position)
  if (highest === 0) return weights
  return {
    elo: elo / highest,
    skill: skill / highest,
    pace: pace / highest,
    goals: goals / highest,
    position: position / highest,
  }
}

/**
 * Swaps in place until a full round of pairs brings no gain or the steps run
 * out, and returns the cost reached.
 */
function descend(search: Search, teamOf: number[]): number {
  const { shares, teamCount } = search
  const totals = totalsByTeam(shares, teamOf, teamCount)
  search.stepsLeft -= shares.length
  let cost = evaluate(search, totals, teamOf)

  const pairs = (shares.length * (shares.length - 1)) / 2
  let pairsWithoutGain = 0
  let one = 0
  let other = 0
  while (pairsWithoutGain < pairs) {
    other++
    if (other === shares.length) {
      one = one + 2 < shares.length ? one + 1 : 0
      other = one + 1
    }
    pairsWithoutGain++
    if (teamOf[one] === teamOf[other]) continue
    if (search.stepsLeft <= 0) break
    swap(shares, totals, teamOf, one, other)
    const swappedCost = evaluate(search, totals, teamOf)
    if (swappedCost < cost - COST_ROUNDING) {
      cost = swappedCost
      pairsWithoutGain = 0
    } else {
      swap(shares, totals, teamOf, one, other)
    }
  }
  return cost
}

function totalsByTeam(
  shares: readonly TeamTotals[],
  teamOf: readonly number[],
  teamCount: number
): TeamTotals[] {
  const totals = Array.from({ length: teamCount }, emptyTotals)
  shares.forEach((share, index) => addShare(totals[teamOf[index]], share))
  return totals
}

/** The two players may be teammates, and then nothing changes. */
function swapAtRandom(teamOf: number[], random: SeededRandom): void {
  const one = random.below(teamOf.length)
  const other = random.below(teamOf.length)
  const teamOfOne = teamOf[one]
  teamOf[one] = teamOf[other]
  teamOf[other] = teamOfOne
}

/** The avoided division costs too much to settle on, so the search moves past it. */
function evaluate(
  search: Search,
  totals: readonly TeamTotals[],
  teamOf: readonly number[]
): number {
  const cost = costOfTotals(totals, search.averageTeamSize, search.weights)
  search.stepsLeft -= search.teamCount
  if (search.near.accepts(cost)) {
    search.stepsLeft -= teamOf.length
    if (!search.near.add(cost, teamOf)) return Number.POSITIVE_INFINITY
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
