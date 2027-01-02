import type { Season } from "@meujogo/shared"
import { useSearchParams } from "next/navigation"

/** The season of the address or, when the group does not have it, the open one. */
export function useChosenSeason(seasons: readonly Season[] | undefined) {
  const asked = useSearchParams().get("season")
  const open = seasons?.find(({ status }) => status === "open")

  return {
    season: seasons?.find(({ id }) => id === asked) ?? open,
    choose({ id, status }: Season): void {
      const params = new URLSearchParams(window.location.search)
      if (status === "open") params.delete("season")
      else params.set("season", id)
      const query = params.toString()
      // Of the browser, because the router would read the page again from the server.
      window.history.replaceState(null, "", query ? `?${query}` : window.location.pathname)
    },
  }
}
