import type { FieldTeams } from "./types.ts"

export function assertDifferentTeams({ teamAId, teamBId }: FieldTeams): void {
  if (teamAId === teamBId) {
    throw new RangeError(`a team cannot play against itself: ${teamAId}`)
  }
}

export function assertTeamsOfTheSession(
  match: FieldTeams,
  teamIds: readonly string[]
): void {
  assertDifferentTeams(match)
  for (const teamId of [match.teamAId, match.teamBId]) {
    if (!teamIds.includes(teamId)) {
      throw new RangeError(`team of the match is not in teamIds: ${teamId}`)
    }
  }
}
