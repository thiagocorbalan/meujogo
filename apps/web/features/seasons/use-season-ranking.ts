import type { Season } from "@meujogo/shared"
import { useQuery } from "@tanstack/react-query"
import { useSearchParams } from "next/navigation"
import { seasonOf, seasonRankingQuery, seasonsQuery } from "./season-queries"

/** Somebody else can close a session, or the season, while this one is on the screen. */
const REREAD_MS = 60_000

/** The ranking of the season of the address or, when the group does not have it, of the open one. */
export function useSeasonRanking(slug: string, includeGuests: boolean) {
  const asked = useSearchParams().get("season")
  const round = useQuery({
    ...seasonRankingQuery(slug, { asked, includeGuests }),
    // One that was never read has an error with a button in its place, which a new try would take away.
    refetchInterval: ({ state }) => state.data?.season.status === "open" && REREAD_MS,
  })
  const { data: known } = useQuery(seasonsQuery(slug))
  const seasons = round.data?.seasons ?? known

  return {
    seasons,
    season: round.data?.season ?? (seasons && seasonOf(seasons, asked)),
    ranking: round.data?.ranking,
    error: round.error,
    isFetching: round.isFetching,
    refetch: round.refetch,
    choose: writeSeason,
  }
}

function writeSeason({ id, status }: Season): void {
  const params = new URLSearchParams(window.location.search)
  if (status === "open") params.delete("season")
  else params.set("season", id)
  const query = params.toString()
  // Of the browser, because the router would read the page again from the server.
  window.history.replaceState(null, "", query ? `?${query}` : window.location.pathname)
}
