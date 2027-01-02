import type { MatchEvent, MatchStay } from "../match/types.ts"
import type { ScorerMatch } from "../standings/types.ts"

/** A finished match, of any night. */
export interface PlayedMatch extends ScorerMatch {
  /** Without the pauses. */
  readonly playedS: number
  /** In the order they were recorded. */
  readonly stays: readonly MatchStay[]
  /** The voided ones and the changes of players may come, and count for nobody. */
  readonly events: readonly MatchEvent[]
}

export interface PlayerStats {
  readonly playerId: string
  readonly matches: number
  readonly wins: number
  readonly draws: number
  readonly losses: number
  readonly points: number
  /** With the penalties and without the own goals. */
  readonly goals: number
  readonly penaltyGoals: number
  readonly assists: number
  readonly ownGoals: number
  readonly penaltiesTaken: number
  readonly penaltiesScored: number
  /** As the goalkeeper. */
  readonly penaltiesSaved: number
  readonly playedS: number
  /** With at least one stay in the goal. */
  readonly goalkeeperMatches: number
  readonly goalkeeperWins: number
  /** While in the goal, with the own goals. */
  readonly goalsConceded: number
  /** Matches in the goal without conceding. */
  readonly cleanSheets: number
}
