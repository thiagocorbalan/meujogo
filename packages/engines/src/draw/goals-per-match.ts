import { assertIntegerAtLeast, assertUniqueIds } from "../validation.ts"

const MIN_MATCHES_FOR_OWN_AVERAGE = 5

export interface GoalRecord {
  readonly id: string
  /** Own goals do not count. */
  readonly goals: number
  readonly matches: number
}

/** Expects the whole group: the group average comes from the records received. */
export function goalsPerMatchOf(
  group: readonly GoalRecord[]
): Map<string, number> {
  assertUniqueIds("group", group)
  let totalGoals = 0
  let totalMatches = 0
  for (const { id, goals, matches } of group) {
    assertIntegerAtLeast(`goals of ${id}`, goals, 0)
    assertIntegerAtLeast(`matches of ${id}`, matches, 0)
    if (matches === 0 && goals > 0) {
      throw new RangeError(`${id} has goals without a match`)
    }
    totalGoals += goals
    totalMatches += matches
  }
  const groupAverage = totalMatches === 0 ? 0 : totalGoals / totalMatches
  return new Map(
    group.map(({ id, goals, matches }) => [
      id,
      matches < MIN_MATCHES_FOR_OWN_AVERAGE ? groupAverage : goals / matches,
    ])
  )
}
