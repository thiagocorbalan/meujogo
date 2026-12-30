import { imbalanceCost } from "../imbalance-cost.ts"
import type { DrawPlayer, DrawWeights } from "../types.ts"
import { idsOf } from "./players.ts"

export const COST_ROUNDING = 1e-6

export interface RankedDivision {
  key: string
  ids: string[][]
  cost: number
}

/** The highest cost that still counts as close to the lowest one. */
export function nearLimit(lowestCost: number): number {
  return lowestCost * 1.05 + COST_ROUNDING
}

/** Every division, from the lowest cost to the highest. */
export function rankedDivisions(
  players: readonly DrawPlayer[],
  playersPerTeam: number,
  weights?: DrawWeights
): RankedDivision[] {
  const teamCount = players.length / playersPerTeam
  const sizes = Array.from({ length: teamCount }, () => playersPerTeam)
  return rankedDivisionsOfSizes(players, sizes, weights)
}

export function rankedDivisionsOfSizes(
  players: readonly DrawPlayer[],
  sizes: readonly number[],
  weights?: DrawWeights
): RankedDivision[] {
  return allDivisions(players, sizes)
    .map((teams) => ({
      key: divisionKey(teams),
      ids: teams.map(idsOf),
      cost: imbalanceCost(teams, weights),
    }))
    .sort((one, other) => one.cost - other.cost)
}

/**
 * The keys a draw may give: close to the lowest cost of all, or else the
 * cheapest ones other than the previous division.
 */
export function allowedKeys(
  ranked: readonly RankedDivision[],
  previousKey?: string
): Set<string> {
  const others = ranked.filter(({ key }) => key !== previousKey)
  const limit = Math.max(
    nearLimit(ranked[0].cost),
    others[0].cost + COST_ROUNDING
  )
  return new Set(
    others.filter(({ cost }) => cost <= limit).map(({ key }) => key)
  )
}

/** Every way to split the players into teams of these sizes, once each. */
function allDivisions(
  players: readonly DrawPlayer[],
  sizes: readonly number[]
): DrawPlayer[][][] {
  if (players.length === 0) return [[]]
  const [first, ...others] = players
  return [...new Set(sizes)].flatMap((size) => {
    const otherSizes = sizes.toSpliced(sizes.indexOf(size), 1)
    return combinations(others, size - 1).flatMap((mates) => {
      const left = others.filter((other) => !mates.includes(other))
      return allDivisions(left, otherSizes).map((rest) => [
        [first, ...mates],
        ...rest,
      ])
    })
  })
}

/** The same key for the same division, whatever the order of teams and players. */
export function divisionKey(teams: readonly (readonly DrawPlayer[])[]): string {
  return teams
    .map((team) =>
      team
        .map(({ id }) => id)
        .sort()
        .join(",")
    )
    .sort()
    .join("|")
}

function combinations<T>(items: readonly T[], size: number): T[][] {
  if (size === 0) return [[]]
  return items.flatMap((item, index) =>
    combinations(items.slice(index + 1), size - 1).map((rest) => [
      item,
      ...rest,
    ])
  )
}
