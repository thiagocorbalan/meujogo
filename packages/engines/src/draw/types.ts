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
