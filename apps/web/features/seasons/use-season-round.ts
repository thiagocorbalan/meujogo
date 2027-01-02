import type { Season } from "@meujogo/shared"
import { useQuery, type Query, type UseQueryResult } from "@tanstack/react-query"
import { useSearchParams } from "next/navigation"
import { seasonOf, seasonsQuery } from "./season-queries"

/** Somebody else can close a session, or the season, while this one is on the screen. */
export const REREAD_MS = 60_000

type SeasonRound = { seasons: Season[]; season: Season }

/** The id of the season in the address, which the group may not have. */
export function useAskedSeason(): string | null {
  return useSearchParams().get("season")
}

/** One that was never read has an error with a button in its place, which a new try would take away. */
export function rereadWhileOpen({ state }: Pick<Query<SeasonRound>, "state">): number | false {
  return state.data?.season.status === "open" && REREAD_MS
}

/** What a screen of one season reads, with the seasons to choose from even when the rest fails. */
export function useSeasonRound<Round extends SeasonRound>(slug: string, asked: string | null, round: UseQueryResult<Round>) {
  const { data: known } = useQuery(seasonsQuery(slug))
  const seasons = round.data?.seasons ?? known

  return {
    seasons,
    season: round.data?.season ?? (seasons && seasonOf(seasons, asked)),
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
