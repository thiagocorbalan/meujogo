import { assertIntegerAtLeast } from "../validation.ts"
import { MIN_TITLES_OF_A_LEGEND } from "./title-rules.ts"
import type { TitleWinner } from "./types.ts"

export interface TitleTotal {
  readonly playerId: string
  /** All of them, of every season. */
  readonly titles: number
}

/** In the order received. */
export function legends(totals: readonly TitleTotal[]): TitleWinner[] {
  for (const { playerId, titles } of totals) {
    assertIntegerAtLeast(`titles of ${playerId}`, titles, 0)
  }
  return totals
    .filter(({ titles }) => titles >= MIN_TITLES_OF_A_LEGEND)
    .map(({ playerId, titles }) => ({ playerId, value: titles }))
}
