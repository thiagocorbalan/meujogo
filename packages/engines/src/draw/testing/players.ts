import type { DrawPlayer } from "../types.ts"

export function player(
  id: string,
  attributes: Partial<DrawPlayer> = {}
): DrawPlayer {
  return {
    id,
    elo: 1200,
    skill: "medium",
    fieldPosition: "midfield",
    pace: "medium",
    goalsPerMatch: 0,
    ...attributes,
  }
}
