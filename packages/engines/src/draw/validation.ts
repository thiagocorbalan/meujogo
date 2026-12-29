import { FIELD_POSITIONS, PACE_LEVELS, SKILL_LEVELS } from "./levels.ts"
import type { DrawPlayer, DrawWeights } from "./types.ts"

const WEIGHT_NAMES = ["elo", "skill", "pace", "goals", "position"] as const

export function assertIntegerAtLeast(
  name: string,
  value: number,
  minimum: number
): void {
  if (!Number.isSafeInteger(value) || value < minimum) {
    throw new RangeError(
      `${name} must be an integer of at least ${String(minimum)}, got ${String(value)}`
    )
  }
}

export function assertUniqueIds(
  listName: string,
  items: readonly { readonly id: string }[]
): void {
  const seen = new Set<string>()
  for (const { id } of items) {
    if (typeof id !== "string") {
      throw new RangeError(`every id in ${listName} must be a string`)
    }
    if (seen.has(id)) throw new RangeError(`duplicate id in ${listName}: ${id}`)
    seen.add(id)
  }
}

export function assertWeights(weights: DrawWeights): void {
  for (const name of WEIGHT_NAMES) {
    assertNotNegative(`weight ${name}`, weights[name])
  }
}

export function assertPlayers(players: readonly DrawPlayer[]): void {
  assertUniqueIds("players", players)
  let eloMagnitude = 0
  let goals = 0
  for (const player of players) {
    if (!Number.isFinite(player.elo)) {
      throw new RangeError(`elo of ${player.id} must be finite`)
    }
    assertNotNegative(`goalsPerMatch of ${player.id}`, player.goalsPerMatch)
    if (
      !isLevelOf(SKILL_LEVELS, player.skill) ||
      !isLevelOf(PACE_LEVELS, player.pace) ||
      !FIELD_POSITIONS.includes(player.fieldPosition)
    ) {
      throw new RangeError(`unknown attribute value for ${player.id}`)
    }
    eloMagnitude += Math.abs(player.elo)
    goals += player.goalsPerMatch
  }
  // Finite values can still overflow once a team adds them up.
  if (!Number.isFinite(eloMagnitude) || !Number.isFinite(goals)) {
    throw new RangeError("elo and goalsPerMatch must add up to finite totals")
  }
}

// `hasOwn` alone would turn ["high"] into the key "high".
function isLevelOf(levels: object, value: unknown): boolean {
  return typeof value === "string" && Object.hasOwn(levels, value)
}

function assertNotNegative(name: string, value: number): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(
      `${name} must be a finite number of at least 0, got ${String(value)}`
    )
  }
}
