import { queryOptions, type QueryClient } from "@tanstack/react-query"
import { received } from "../../../lib/device-clock"
import { apiQueryDefaults } from "../../../lib/query-client"
import { confirmAccount, isStillSignedIn } from "../../access/access-query"
import { groupQuery } from "../../group-shell/group-queries"
import { invalidateSession, matchKey, sessionPathOf } from "../../sessions/session-queries"
import { createHttpMatchGateway } from "../adapters/http-match-gateway"
import type { InSession, MatchGateway, ReceivedMatch } from "../application/match-gateway"
import { newestMatch } from "../application/newest-match"
import { toAppError, toSenderError } from "./match-errors"

export type MatchPlace = { slug: string; sessionId: string; matchId: string }

export const matchPathOf = ({ slug, sessionId, matchId }: MatchPlace) => `${sessionPathOf(slug, sessionId)}/matches/${matchId}`

/** `null` when the session has no such match. */
export function matchQuery(place: MatchPlace) {
  const { slug, sessionId, matchId } = place
  return queryOptions({
    queryKey: matchKey(slug, sessionId, matchId),
    queryFn: async ({ client }) => {
      const match = await gatewayOf(place, () => Promise.resolve())
        .load()
        .catch((error: unknown) => Promise.reject(toAppError(error)))
      // The same answer comes when it is the group that is gone.
      if (!match) void client.invalidateQueries({ queryKey: groupQuery(slug).queryKey, exact: true })
      return match
    },
    ...apiQueryDefaults,
    // Off by default for `networkMode: "always"`.
    refetchOnReconnect: true,
    // Until it is over, another device can change the match at any moment.
    staleTime: ({ state }) => (state.data?.status === "finished" ? apiQueryDefaults.staleTime : 0),
    structuralSharing: (shown, read) => newestOf(shown as ReceivedMatch | null | undefined, read as ReceivedMatch | null),
  })
}

/** Signs only as the person who opened the match, whoever signed in on another tab since then. */
export function matchGateway(queryClient: QueryClient, place: MatchPlace, email: string): MatchGateway<InSession> {
  return gatewayOf(place, async () => {
    try {
      await confirmAccount(queryClient, email, null)
    } catch (error) {
      throw toSenderError(error)
    }
  })
}

function gatewayOf(place: MatchPlace, confirmSender: () => Promise<void>): MatchGateway<InSession> {
  return createHttpMatchGateway({
    sessionPath: sessionPathOf(place.slug, place.sessionId),
    matchId: place.matchId,
    receive: received,
    confirmSender,
  })
}

export async function storeMatch(
  queryClient: QueryClient,
  place: MatchPlace,
  match: ReceivedMatch,
  sender: string
): Promise<void> {
  const { queryKey } = matchQuery(place)
  // Canceling would stop what the next account is reading.
  if (!isStillSignedIn(queryClient, sender)) return
  const wasReading = queryClient.isFetching({ queryKey }) > 0
  await queryClient.cancelQueries({ queryKey })
  if (!isStillSignedIn(queryClient, sender)) return
  queryClient.setQueryData(queryKey, (shown) => newestOf(shown, match))
  // It could have brought what another device did after this answer.
  if (wasReading) void queryClient.invalidateQueries({ queryKey })
  invalidateSession(queryClient, place.slug, place.sessionId)
}

/** The match as it is now, and not through a read that started before what changed it. */
export async function rereadMatch(
  queryClient: QueryClient,
  place: MatchPlace,
  options: { retry?: false } = {}
): Promise<ReceivedMatch | null> {
  const query = matchQuery(place)
  await queryClient.cancelQueries({ queryKey: query.queryKey })
  return queryClient.fetchQuery({ ...query, staleTime: 0, ...options })
}

function newestOf(shown: ReceivedMatch | null | undefined, arrived: ReceivedMatch | null): ReceivedMatch | null {
  return shown && arrived ? newestMatch(shown, arrived) : arrived
}
