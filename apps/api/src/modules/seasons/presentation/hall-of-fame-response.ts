import type { HallOfFame } from "@meujogo/shared"
import type {
  ChampionPhoto,
  ChampionPhotoUrls,
} from "../../../kernel/champion-photo-urls.js"
import type { HallOfFameView } from "../application/get-hall-of-fame.js"
import { toPlayerResponse, type RankingReader } from "./season-response.js"

interface HallOfFameReader extends RankingReader {
  readonly slug: ChampionPhoto["slug"]
  readonly photoUrls: ChampionPhotoUrls
}

export function toHallOfFameResponse(
  { season, seasonChampions, sessions }: HallOfFameView,
  reader: HallOfFameReader
): HallOfFame {
  return {
    season,
    seasonChampions:
      seasonChampions?.map((player) => ({
        player: toPlayerResponse(player, reader),
        value: 1,
      })) ?? null,
    sessions: sessions.map(
      ({ id, startsAt, championPhotoKey: key, champions }) => ({
        ...{ id, startsAt: startsAt.toISOString() },
        championPhotoUrl:
          key &&
          reader.photoUrls.urlOf({ slug: reader.slug, sessionId: id, key }),
        champions: champions.map(({ team, players }) => ({
          team,
          players: players.map((player) => toPlayerResponse(player, reader)),
        })),
      })
    ),
  }
}
