import { groupTied, withPositions } from "./shared-positions.ts"

interface PlayedRecord {
  readonly matches: number
  readonly wins: number
}

/**
 * The highest count first, then fewer matches, then more wins. Who has none is out.
 * Who ties in everything shares the position, in the order received.
 */
export function rankByCount<
  Key extends string,
  Row extends PlayedRecord & Readonly<Record<Key, number>>,
>(key: Key, rows: readonly Row[]): (Row & { readonly position: number })[] {
  const counted = rows.filter((row) => row[key] > 0)
  return withPositions(
    groupTied(
      counted,
      (one, other) =>
        other[key] - one[key] ||
        one.matches - other.matches ||
        other.wins - one.wins
    )
  )
}
