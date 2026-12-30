import type { FinishedMatch } from "./types.ts"

export function isPlaying(
  { teamAId, teamBId }: FinishedMatch,
  teamId: string
): boolean {
  return teamId === teamAId || teamId === teamBId
}

export function opponentOf(
  { teamAId, teamBId }: FinishedMatch,
  teamId: string
): string {
  return teamId === teamAId ? teamBId : teamAId
}

/** The loser or, in a draw, who was not chosen to stay. */
export function yieldingTeamOf(match: FinishedMatch): string | undefined {
  const stayingId = match.winnerId ?? match.stayingTeamId
  return stayingId === undefined ? undefined : opponentOf(match, stayingId)
}
