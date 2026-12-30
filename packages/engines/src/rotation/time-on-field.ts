import { isPlaying, yieldingTeamOf } from "./finished-match.ts"
import type { FinishedMatch } from "./types.ts"

const MATCHES_TO_LEAVE = 2

function matchesInARow(
  matches: readonly FinishedMatch[],
  teamId: string
): number {
  const lastOff = matches.findLastIndex((match) => !isPlaying(match, teamId))
  return matches.length - 1 - lastOff
}

export function hasCompletedTwoInARow(
  matches: readonly FinishedMatch[],
  teamId: string
): boolean {
  return matchesInARow(matches, teamId) >= MATCHES_TO_LEAVE
}

/** Of the two teams of the last match. */
export function longestOnField(matches: readonly FinishedMatch[]): string {
  const lastMatch = matches[matches.length - 1]
  const { teamAId, teamBId } = lastMatch
  const difference =
    matchesInARow(matches, teamAId) - matchesInARow(matches, teamBId)
  if (difference === 0) return yieldingTeamOf(lastMatch) ?? teamBId
  return difference > 0 ? teamAId : teamBId
}
