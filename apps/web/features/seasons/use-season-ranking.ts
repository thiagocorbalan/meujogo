import { useQuery } from "@tanstack/react-query"
import { seasonRankingQuery } from "./season-queries"
import { rereadWhileOpen, useAskedSeason, useSeasonRound } from "./use-season-round"

/** The ranking of the season of the address or, when the group does not have it, of the open one. */
export function useSeasonRanking(slug: string, includeGuests: boolean) {
  const asked = useAskedSeason()
  const round = useQuery({ ...seasonRankingQuery(slug, { asked, includeGuests }), refetchInterval: rereadWhileOpen })

  return { ...useSeasonRound(slug, asked, round), ranking: round.data?.ranking }
}
