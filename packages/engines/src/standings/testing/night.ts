import type { MatchScore } from "../types.ts"

/** `score("AB", "2-1")`: one letter for each team, and the goals of each. */
export function score([teamAId, teamBId]: string, goals: string): MatchScore {
  const [goalsA, goalsB] = goals.split("-").map(Number)
  return { teamAId, teamBId, goalsA, goalsB }
}
