import type { FinishedMatch, RotationTeam } from "../types.ts"

export const NEW_TEAM_ORDER = ["R", "B", "G", "Y", "W", "K"]

export type MatchResult = `${string} wins` | "draw" | `draw, ${string} stays`

/** One letter for each team, and `later` says after how many matches it came. */
export function teams(
  initial: string | readonly string[],
  later: Readonly<Record<string, number>> = {}
): RotationTeam[] {
  return [
    ...[...initial].map((id) => ({ id, matchesBeforeCreation: 0 })),
    ...Object.entries(later).map(([id, matchesBeforeCreation]) => ({
      id,
      matchesBeforeCreation,
    })),
  ]
}

export function match(
  [teamAId, teamBId]: string,
  result: MatchResult
): FinishedMatch {
  return {
    teamAId,
    teamBId,
    winnerId: result.endsWith("wins") ? result[0] : null,
    stayingTeamId: result.endsWith("stays")
      ? result["draw, ".length]
      : undefined,
  }
}
