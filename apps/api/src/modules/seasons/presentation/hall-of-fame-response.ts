import type { HallOfFame } from "@meujogo/shared"
import type { HallOfFameView } from "../application/get-hall-of-fame.js"
import { toPlayerResponse, type RankingReader } from "./season-response.js"

export function toHallOfFameResponse(
  { season, seasonChampions, sessions }: HallOfFameView,
  reader: RankingReader
): HallOfFame {
  return {
    season,
    seasonChampions:
      seasonChampions?.map((player) => ({
        player: toPlayerResponse(player, reader),
        value: 1,
      })) ?? null,
    sessions: sessions.map(({ id, startsAt, champions }) => ({
      ...{ id, startsAt: startsAt.toISOString(), championPhotoUrl: null },
      champions: champions.map(({ team, players }) => ({
        team,
        players: players.map((player) => toPlayerResponse(player, reader)),
      })),
    })),
  }
}
