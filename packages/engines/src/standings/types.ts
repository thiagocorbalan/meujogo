import type { FieldTeams } from "../field-teams.ts"

/** A finished match, with own goals already added to the team they favored. */
export interface MatchScore extends FieldTeams {
  readonly goalsA: number
  readonly goalsB: number
}

export interface ScorerMatch extends MatchScore {
  readonly id: string
}

/**
 * One stay on the field: who left and came back has two in the match, and they come in the
 * order they were recorded.
 */
export interface Participation {
  readonly matchId: string
  readonly playerId: string
  readonly teamId: string
  readonly enteredAtS: number
}
