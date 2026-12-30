import type { FieldTeams } from "../field-teams.ts"

export type RotationMode = "two_in_a_row" | "winner_stays"

export interface RotationTeam {
  readonly id: string
  /** Finished matches when the team was formed: 0 for the drawn teams. */
  readonly matchesBeforeCreation: number
}

export interface FinishedMatch extends FieldTeams {
  /** Null in a draw. */
  readonly winnerId: string | null
  /** Who was chosen to stay after a draw, which only the first match asks. */
  readonly stayingTeamId?: string | undefined
}

export type NextMatchReason =
  | "same_teams"
  | "loser_leaves"
  | "chosen_stays"
  | "two_in_a_row"
  | "winner_stays"
  | "both_leave"
  | "longest_on_field"
