import { sumGoals } from "../goals.ts"
import type { MatchScore } from "./types.ts"

export const POINTS_PER_WIN = 3
const POINTS_PER_DRAW = 1

export interface TeamRecord {
  readonly teamId: string
  readonly points: number
  readonly matches: number
  readonly wins: number
  readonly draws: number
  readonly losses: number
  readonly goalsFor: number
  readonly goalsAgainst: number
  readonly goalDifference: number
}

interface TeamResult {
  readonly goalsFor: number
  readonly goalsAgainst: number
}

export function recordOf(
  teamId: string,
  matches: readonly MatchScore[]
): TeamRecord {
  const results = matches.flatMap((match) => resultsOf(teamId, match))
  const wins = results.filter(
    ({ goalsFor, goalsAgainst }) => goalsFor > goalsAgainst
  ).length
  const draws = results.filter(
    ({ goalsFor, goalsAgainst }) => goalsFor === goalsAgainst
  ).length
  const goalsFor = sumGoals(results.map((result) => result.goalsFor))
  const goalsAgainst = sumGoals(results.map((result) => result.goalsAgainst))
  return {
    teamId,
    points: wins * POINTS_PER_WIN + draws * POINTS_PER_DRAW,
    matches: results.length,
    wins,
    draws,
    losses: results.length - wins - draws,
    goalsFor,
    goalsAgainst,
    goalDifference: goalsFor - goalsAgainst,
  }
}

function resultsOf(
  teamId: string,
  { teamAId, teamBId, goalsA, goalsB }: MatchScore
): TeamResult[] {
  if (teamId === teamAId) return [{ goalsFor: goalsA, goalsAgainst: goalsB }]
  if (teamId === teamBId) return [{ goalsFor: goalsB, goalsAgainst: goalsA }]
  return []
}
