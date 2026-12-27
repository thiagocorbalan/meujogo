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

const SKILLS = ["low", "medium", "high"] as const
const POSITIONS = ["defense", "midfield", "attack"] as const
const PACES = ["slow", "medium", "fast"] as const

/** A varied roster where each `variant` gives the same ids other attributes. */
export function roster(size: number, variant = 0): DrawPlayer[] {
  return Array.from({ length: size }, (_, index) => {
    const mix = (index + 1) * 7919 + variant * 104729
    return player(`p${String(index)}`, {
      elo: 1000 + (mix % 401),
      skill: SKILLS[mix % 3],
      fieldPosition: POSITIONS[Math.floor(mix / 3) % 3],
      pace: PACES[Math.floor(mix / 9) % 3],
      goalsPerMatch: (mix % 13) / 10,
    })
  })
}

export function idsOf(players: readonly DrawPlayer[]): string[] {
  return players.map(({ id }) => id)
}
