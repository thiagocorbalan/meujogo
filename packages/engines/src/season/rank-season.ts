import { groupTied, withPositions } from "../standings/shared-positions.ts"
import type { PlayerStats } from "../stats/types.ts"
import { assertIntegerAtLeast, assertUniqueIds } from "../validation.ts"

/** Of who played at least one match of the season. */
export type SeasonRecord = Pick<
  PlayerStats,
  "playerId" | "points" | "matches" | "wins" | "goals"
>

export type SeasonPlace<Record extends SeasonRecord> = Record & {
  /** Who ties in everything shares it, and the next one skips: 1, 1, 3. */
  readonly position: number
}

/** Best first. Who ties in everything keeps the order received. */
export function rankSeason<Record extends SeasonRecord>(
  records: readonly Record[]
): SeasonPlace<Record>[] {
  assertRecords(records)
  return withPositions(groupTied(records, compareRecords))
}

function compareRecords(one: SeasonRecord, other: SeasonRecord): number {
  return (
    other.points - one.points ||
    comparePointsRate(one, other) ||
    other.wins - one.wins ||
    other.goals - one.goals
  )
}

/** Cross-multiplied in whole numbers: a division could untie two equal rates by rounding. */
function comparePointsRate(one: SeasonRecord, other: SeasonRecord): number {
  return other.points * one.matches - one.points * other.matches
}

function assertRecords(records: readonly SeasonRecord[]): void {
  assertUniqueIds(
    "records",
    records.map(({ playerId }) => ({ id: playerId }))
  )
  for (const { playerId, points, matches, wins, goals } of records) {
    assertIntegerAtLeast(`points of ${playerId}`, points, 0)
    assertIntegerAtLeast(`matches of ${playerId}`, matches, 1)
    assertIntegerAtLeast(`wins of ${playerId}`, wins, 0)
    assertIntegerAtLeast(`goals of ${playerId}`, goals, 0)
  }
}
