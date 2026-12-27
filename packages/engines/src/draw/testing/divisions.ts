import type { DrawPlayer } from "../types.ts"

/** Every way to split the players into teams of the same size, once each. */
export function allDivisions(
  players: readonly DrawPlayer[],
  playersPerTeam: number
): DrawPlayer[][][] {
  if (players.length === 0) return [[]]
  const [first, ...others] = players
  return combinations(others, playersPerTeam - 1).flatMap((mates) => {
    const left = others.filter((other) => !mates.includes(other))
    return allDivisions(left, playersPerTeam).map((rest) => [
      [first, ...mates],
      ...rest,
    ])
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
