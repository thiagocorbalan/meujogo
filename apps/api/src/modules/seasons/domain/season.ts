export interface SeasonRef {
  readonly groupId: string
  readonly seasonId: string
}

export type SeasonStatus = "open" | "closed"

export interface Season {
  readonly id: string
  readonly name: string
  /** Days in São Paulo, as `2026-01-31`. */
  readonly startsOn: string
  readonly endsOn: string | null
  readonly status: SeasonStatus
  readonly closedSessions: number
}

export interface NewSeason {
  readonly name: string
  readonly startsOn: string
}
