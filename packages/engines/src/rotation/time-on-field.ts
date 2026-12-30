import { playedIn, yieldingTeamOf } from "./finished-match.ts"
import type { FinishedMatch } from "./types.ts"

const MATCHES_TO_LEAVE = 2

function matchesInARow(
  matches: readonly FinishedMatch[],
  teamId: string
): number {
  const lastOff = matches.findLastIndex((match) => !playedIn(match, teamId))
  return matches.length - 1 - lastOff
}

export function hasCompletedTwoInARow(
  matches: readonly FinishedMatch[],
  teamId: string
): boolean {
  return matchesInARow(matches, teamId) >= MATCHES_TO_LEAVE
}

/**
 * Who has been longer on the field in the last match. A tie goes to who lost or
 * was not chosen to stay and, without either, to Team B.
 */
export function leaverByTimeOnField(matches: readonly FinishedMatch[]): string {
  const lastMatch = matches[matches.length - 1]
  const { teamAId, teamBId } = lastMatch
  const difference =
    matchesInARow(matches, teamAId) - matchesInARow(matches, teamBId)
  if (difference === 0) return yieldingTeamOf(lastMatch) ?? teamBId
  return difference > 0 ? teamAId : teamBId
}
