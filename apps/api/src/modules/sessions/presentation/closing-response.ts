import type {
  ClosingPreview,
  PlayerIdentity,
  SessionResult,
} from "@meujogo/shared"
import type { RosterPlayer } from "../application/ports/attendance-roster.js"
import type { ClosingPreviewView } from "../application/preview-closing.js"
import {
  championIdsOf,
  type ResultView,
} from "../application/session-result.js"

type ToPlayer = (player: RosterPlayer) => PlayerIdentity

export function toClosingPreview(
  { standings, unratedPlayers }: ClosingPreviewView,
  toPlayer: ToPlayer
): ClosingPreview {
  return {
    ...rankingOf(standings),
    // Who cannot see the list does not learn that it exists.
    ...(unratedPlayers && { unratedPlayers: unratedPlayers.map(toPlayer) }),
  }
}

export function toResultResponse(
  { standings, elo, closedAt }: ResultView,
  toPlayer: ToPlayer
): SessionResult {
  return {
    ...rankingOf(standings),
    elo: elo.map(({ player, before, after }) => ({
      ...toPlayer(player),
      ...{ before, after, delta: after - before },
    })),
    closedAt: closedAt.toISOString(),
  }
}

function rankingOf(standings: ResultView["standings"]) {
  return { standings: [...standings], champions: championIdsOf(standings) }
}
