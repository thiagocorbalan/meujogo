import { focusManager, useQuery, type UseQueryResult } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { seasonRankingQuery } from "./season-queries"
import { REREAD_MS, rereadWhileOpen, useAskedSeason, useSeasonRound } from "./use-season-round"

/** The ranking of the season of the address or, when the group does not have it, of the open one. */
export function useSeasonRanking(slug: string, includeGuests: boolean) {
  const asked = useAskedSeason()
  const round = useQuery({ ...seasonRankingQuery(slug, { asked, includeGuests }), refetchInterval: rereadWhileOpen })
  const isLeftover = useIsLeftover(round)
  // The next tries can take long, so the first failure is enough to show what there is.
  const isWaiting = isLeftover && round.isFetching && round.failureCount === 0

  return {
    ...useSeasonRound(slug, asked, round),
    /** Missing while what was kept can still be taken for the one of now. */
    ranking: isWaiting ? undefined : round.data?.ranking,
    error: isWaiting ? null : round.error,
    /** Whether what is shown could not be read again. */
    isStale: round.isError || (isLeftover && round.failureCount > 0),
  }
}

/** Whether the ranking is one kept from before the person came to it, and that nothing was heard about since. */
function useIsLeftover({ isFetchedAfterMount, isError, dataUpdatedAt }: UseQueryResult): boolean {
  const [leftAt, setLeftAt] = useState<number | null>(null)

  // Nothing is read every minute while the window is hidden.
  useEffect(
    () =>
      focusManager.subscribe((isFocused) => {
        if (isFocused && Date.now() - dataUpdatedAt > REREAD_MS) setLeftAt(dataUpdatedAt)
      }),
    [dataUpdatedAt]
  )

  // Of the filter on the screen: another one starts it over.
  return !isFetchedAfterMount || (leftAt === dataUpdatedAt && !isError)
}
