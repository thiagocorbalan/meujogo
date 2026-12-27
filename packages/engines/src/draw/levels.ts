import type { DrawFieldPosition, DrawPace, DrawSkill } from "./types.ts"

export const SKILL_LEVELS: Readonly<Record<DrawSkill, number>> = {
  low: 1,
  medium: 2,
  high: 3,
}

export const PACE_LEVELS: Readonly<Record<DrawPace, number>> = {
  slow: 1,
  medium: 2,
  fast: 3,
}

export const FIELD_POSITIONS: readonly DrawFieldPosition[] = [
  "defense",
  "midfield",
  "attack",
]
