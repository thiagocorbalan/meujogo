import type { SessionStatus } from "./session-status.js"

/** Many short matches, or one that lasts the whole game. */
export type MatchFormat = "short" | "single"

/** Copied from the group, so that a later change there does not reach the session. */
export interface SessionConfig {
  readonly fieldPlayersPerTeam: number
  readonly maxTeams: number
  readonly sessionDurationMin: number
  readonly matchDurationMin: number
  readonly changeoverEnabled: boolean
  readonly changeoverMin: number
  readonly goalkeeperMode: "fixed" | "per_team" | "none"
  readonly rotationMode: "two_in_a_row" | "winner_stays"
  readonly leftoverPolicy: "rotate_loser" | "substitution_only" | "distribute"
  readonly assistsEnabled: boolean
  readonly drawMode: "random" | "balanced"
  readonly eloKFactor: number
}

export interface SessionVenue {
  readonly id: string
  readonly name: string | null
  readonly address: string | null
  readonly mapsUrl: string | null
}

export interface Session {
  readonly id: string
  readonly startsAt: Date
  readonly status: SessionStatus
  readonly matchFormat: MatchFormat
  readonly plannedMatches: number
  readonly venue: SessionVenue
  readonly config: SessionConfig
}
