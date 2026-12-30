import { assertDifferentTeams } from "../field-teams.ts"
import { assertUniqueIds } from "../validation.ts"
import { isPlaying } from "./finished-match.ts"
import type { FinishedMatch, RotationMode, RotationTeam } from "./types.ts"

export function assertRotationMode(mode: RotationMode): void {
  if (mode !== "two_in_a_row" && mode !== "winner_stays") {
    throw new RangeError(`unknown rotation mode: ${String(mode)}`)
  }
}

export function assertTeams(
  teams: readonly RotationTeam[],
  finishedMatches: number
): void {
  if (teams.length < 2) throw new RangeError("a match needs at least 2 teams")
  assertUniqueIds("teams", teams)
  for (const { id, matchesBeforeCreation } of teams) {
    if (
      !Number.isSafeInteger(matchesBeforeCreation) ||
      matchesBeforeCreation < 0 ||
      matchesBeforeCreation > finishedMatches
    ) {
      throw new RangeError(
        `matchesBeforeCreation of ${id} must be an integer from 0 to ${String(finishedMatches)}, got ${String(matchesBeforeCreation)}`
      )
    }
  }
}

export function assertFinishedMatch(match: FinishedMatch): void {
  assertDifferentTeams(match)
  const { winnerId, stayingTeamId } = match
  if (winnerId !== null) assertPlayedIn(match, "winnerId", winnerId)
  if (stayingTeamId !== undefined) {
    assertPlayedIn(match, "stayingTeamId", stayingTeamId)
  }
}

export function assertPlayedIn(
  match: FinishedMatch,
  name: string,
  teamId: string
): void {
  if (!isPlaying(match, teamId)) {
    throw new RangeError(`${name} is not a team of the match: ${teamId}`)
  }
}
