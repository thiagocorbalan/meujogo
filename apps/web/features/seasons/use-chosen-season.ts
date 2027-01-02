import type { Season } from "@meujogo/shared"
import { useQuery } from "@tanstack/react-query"
import { useSearchParams } from "next/navigation"
import { seasonsQuery } from "./season-queries"

/** Somebody else can close a session, or the season, while this one is on the screen. */
const REREAD_MS = 60_000

/** The seasons of the group, and the one of the address or, when the group does not have it, the open one. */
export function useChosenSeason(slug: string) {
  const asked = useSearchParams().get("season")
  const seasons = useQuery({
    ...seasonsQuery(slug),
    refetchInterval: ({ state }) => rereadEvery(seasonOf(state.data, asked)),
  })

  return { seasons, season: seasonOf(seasons.data, asked), choose: writeSeason }
}

export function rereadEvery(season: Season | undefined): number | false {
  return season?.status === "open" && REREAD_MS
}

function seasonOf(seasons: readonly Season[] | undefined, asked: string | null): Season | undefined {
  return seasons?.find(({ id }) => id === asked) ?? seasons?.find(({ status }) => status === "open")
}

function writeSeason({ id, status }: Season): void {
  const params = new URLSearchParams(window.location.search)
  if (status === "open") params.delete("season")
  else params.set("season", id)
  const query = params.toString()
  // Of the browser, because the router would read the page again from the server.
  window.history.replaceState(null, "", query ? `?${query}` : window.location.pathname)
}
