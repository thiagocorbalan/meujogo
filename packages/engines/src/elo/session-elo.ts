import { compareIds } from "../compare-ids.ts"
import { matchDeltas } from "./match-deltas.ts"
import { sumInAnyOrder } from "./sum-in-any-order.ts"
import type { EloChange, SessionEloInput } from "./types.ts"
import {
  assertEloMatches,
  assertGoalkeeperMode,
  assertKFactor,
  assertPlayerElos,
} from "./validation.ts"

/** One change for each player with a match that counts, ordered by id. */
export function sessionElo({
  kFactor,
  goalkeeperMode,
  players,
  matches,
}: SessionEloInput): EloChange[] {
  assertKFactor(kFactor)
  assertGoalkeeperMode(goalkeeperMode)
  assertPlayerElos(players)
  assertEloMatches(matches, players)

  const eloOf = new Map(players.map(({ id, elo }) => [id, elo]))
  const deltasByMatch = matches.map((match) =>
    matchDeltas(match, { kFactor, goalkeeperMode, eloOf })
  )
  return players
    .flatMap(({ id, elo }) => {
      const deltas = deltasByMatch.flatMap((deltaOf) => deltaOf.get(id) ?? [])
      return deltas.length === 0 ? [] : [changeOf(id, elo, deltas)]
    })
    .sort((one, other) => compareIds(one.playerId, other.playerId))
}

function changeOf(
  playerId: string,
  elo: number,
  deltas: readonly number[]
): EloChange {
  const delta = sumInAnyOrder(deltas)
  return {
    playerId,
    before: withoutNegativeZero(elo),
    delta,
    after: withoutNegativeZero(Math.round(elo + delta)),
  }
}

function withoutNegativeZero(value: number): number {
  return value + 0
}
