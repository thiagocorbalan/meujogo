import type { FieldTeams } from "../field-teams.ts"

/** A finished match, with own goals already added to the team they favored. */
export interface MatchScore extends FieldTeams {
  readonly goalsA: number
  readonly goalsB: number
}
