import { pointsRateOf } from "@meujogo/engines"
import type {
  PlayerIdentity,
  SeasonClosingPreview,
  SeasonRanking,
  SeasonStanding as SeasonStandingResponse,
} from "@meujogo/shared"
import type { ImageStore } from "../../../kernel/image-store.js"
import type { SeasonRankingView } from "../application/get-season-ranking.js"
import type { SeasonClosingPreviewView } from "../application/preview-season-closing.js"
import type { SeasonStanding } from "../application/season-line.js"
import type { SeasonPlayer } from "../domain/season-player.js"

export interface RankingReader {
  readonly userId: string
  readonly images: Pick<ImageStore, "urlOf">
}

export function toRankingResponse(
  { standings, championIds }: SeasonRankingView,
  reader: RankingReader
): SeasonRanking {
  return {
    standings: standings.map((standing) =>
      toStandingResponse(standing, reader)
    ),
    champions: championIds && [...championIds],
  }
}

export function toPreviewResponse(
  { champions, topScorers, ...summary }: SeasonClosingPreviewView,
  reader: RankingReader
): SeasonClosingPreview {
  return {
    ...summary,
    champions: champions.map((standing) =>
      toStandingResponse(standing, reader)
    ),
    topScorers: topScorers.map(({ player, goals }) => ({
      player: toPlayerResponse(player, reader),
      goals,
    })),
  }
}

function toStandingResponse(
  standing: SeasonStanding,
  reader: RankingReader
): SeasonStandingResponse {
  const { position, points, matches, wins, draws, losses, goals } = standing
  return {
    position,
    player: toPlayerResponse(standing.player, reader),
    ...{ points, matches, wins, draws, losses, goals },
    pointsRate: pointsRateOf(standing) ?? 0,
  }
}

export function toPlayerResponse(
  player: SeasonPlayer,
  { userId, images }: RankingReader
): PlayerIdentity {
  const { id, name, nickname, position, type, elo } = player
  return {
    ...{ id, name, nickname, position, type, elo },
    avatarUrl: player.avatarKey && images.urlOf(player.avatarKey),
    isMe: player.userId === userId,
  }
}
