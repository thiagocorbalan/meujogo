export type DrawSkill = "low" | "medium" | "high"
export type DrawFieldPosition = "defense" | "midfield" | "attack"
export type DrawPace = "slow" | "medium" | "fast"

export interface DrawPlayer {
  readonly id: string
  readonly elo: number
  readonly skill: DrawSkill
  readonly fieldPosition: DrawFieldPosition
  readonly pace: DrawPace
  readonly goalsPerMatch: number
}

export interface DrawWeights {
  readonly elo: number
  readonly skill: number
  readonly pace: number
  readonly goals: number
  readonly position: number
}

export interface TeamSummary {
  averageElo: number
  goalsPerMatch: number
  positions: Record<DrawFieldPosition, number>
  skill: number
  pace: number
}

export type DrawMode = "random" | "balanced"

/** Where the players beyond `playersPerTeam` in each team go. */
export type DrawLeftovers = "queue" | "distribute"

export interface DrawInput<P extends DrawPlayer> {
  readonly mode: DrawMode
  /** Confirmed field players, in any order. */
  readonly players: readonly P[]
  readonly teamCount: number
  /** The size of every team, or the smallest one when distributing. */
  readonly playersPerTeam: number
  /** Distributing makes everyone play, in teams at most 1 apart. */
  readonly leftovers?: DrawLeftovers
  readonly weights?: DrawWeights
  /** Any safe integer: the same input and seed repeat the draw. */
  readonly seed: number
  /**
   * The ids of each team on screen, even if changed by hand. The balanced mode
   * gives another division whenever one is possible, and the random mode
   * ignores them. They do not change the queue, which follows the seed, except
   * with teams of 1: there, only another queue gives other teams.
   */
  readonly previousTeams?: readonly (readonly string[])[]
}

export interface DrawnTeam<P extends DrawPlayer> {
  players: P[]
  summary: TeamSummary
}

export interface DrawResult<P extends DrawPlayer> {
  teams: DrawnTeam<P>[]
  queue: P[]
  /**
   * The balanced mode gave the previous teams again, as no other division is
   * possible. Always false in the random mode, even if the teams coincide.
   */
  repeated: boolean
}
