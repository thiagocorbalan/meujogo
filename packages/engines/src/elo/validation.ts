import type { GoalkeeperMode } from "../goalkeepers/types.ts"
import { assertMatchScore } from "../standings/validation.ts"
import { assertIntegerAtLeast, assertUniqueIds } from "../validation.ts"
import type { EloMatch, PlayerElo, TierCuts } from "./types.ts"

export function assertKFactor(kFactor: number): void {
  if (!Number.isFinite(kFactor) || kFactor <= 0) {
    throw new RangeError(
      `kFactor must be a finite number above 0, got ${String(kFactor)}`
    )
  }
}

export function assertGoalkeeperMode(mode: GoalkeeperMode): void {
  if (mode !== "fixed" && mode !== "per_team" && mode !== "none") {
    throw new RangeError(`unknown goalkeeper mode: ${String(mode)}`)
  }
}

export function assertFiniteElo(name: string, elo: number): void {
  if (!Number.isFinite(elo)) throw new RangeError(`${name} must be finite`)
}

export function assertPlayerElos(players: readonly PlayerElo[]): void {
  assertUniqueIds("players", players)
  let magnitude = 0
  for (const { id, elo } of players) {
    assertFiniteElo(`elo of ${id}`, elo)
    magnitude += Math.abs(elo)
  }
  // Finite values can still overflow once the average adds them up.
  if (!Number.isFinite(magnitude)) {
    throw new RangeError("elo must add up to a finite total")
  }
}

export function assertEloMatches(
  matches: readonly EloMatch[],
  players: readonly PlayerElo[]
): void {
  const playerIds = new Set(players.map(({ id }) => id))
  for (const match of matches) {
    const teamIds = [match.teamAId, match.teamBId]
    assertMatchScore(match, teamIds)
    for (const { playerId, teamId, enteredAtS } of match.participations) {
      if (!playerIds.has(playerId)) {
        throw new RangeError(`participant without an elo: ${playerId}`)
      }
      if (!teamIds.includes(teamId)) {
        throw new RangeError(`${teamId} is not a team of the match`)
      }
      assertIntegerAtLeast(`enteredAtS of ${playerId}`, enteredAtS, 0)
    }
  }
}

export function assertTierCuts({ silver, gold, diamond }: TierCuts): void {
  const areFinite = [silver, gold, diamond].every(Number.isFinite)
  if (!areFinite || silver >= gold || gold >= diamond) {
    throw new RangeError("tier cuts must be finite and go up at each tier")
  }
}
