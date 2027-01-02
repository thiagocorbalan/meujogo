import { POINTS_PER_WIN } from "../standings/team-record.ts"
import type { PlayerStats } from "./types.ts"

const MIN_MATCHES_FOR_WIN_RATE = 3

/** From 0 to 1. Null while there are too few matches to compare. */
export function winRateOf({
  matches,
  wins,
}: Pick<PlayerStats, "matches" | "wins">): number | null {
  return matches < MIN_MATCHES_FOR_WIN_RATE ? null : wins / matches
}

/** From 0 to 1, of the points in dispute. Null without a match. */
export function pointsRateOf({
  matches,
  points,
}: Pick<PlayerStats, "matches" | "points">): number | null {
  return matches === 0 ? null : points / (matches * POINTS_PER_WIN)
}
