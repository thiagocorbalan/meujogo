import { queryOptions, type QueryClient } from "@tanstack/react-query"
import { received } from "../../../lib/device-clock"
import { apiQueryDefaults } from "../../../lib/query-client"
import { confirmAccount, isStillSignedIn } from "../../access/access-query"
import { groupQuery } from "../../group-shell/group-queries"
import { outdateNextMatch } from "../../sessions/next-match-queries"
import { invalidateSession, matchKey, sessionPathOf } from "../../sessions/session-queries"
import { createHttpMatchGateway, readHttpMatch } from "../adapters/http-match-gateway"
import { endingOf } from "../application/match-ending"
import type { InSession, MatchGateway, ReceivedMatch } from "../application/match-gateway"
import { newestMatch } from "../application/newest-match"
import { toAppError, toSenderError } from "./match-errors"

export type MatchPlace = { slug: string; sessionId: string; matchId: string }

/** `null` when the session has no such match. */
export function matchQuery(place: MatchPlace) {
  const { slug, sessionId, matchId } = place
  return queryOptions({
    queryKey: matchKey(slug, sessionId, matchId),
    queryFn: async ({ client }) => {
      const match = await readHttpMatch(addressOf(place)).catch((error: unknown) => Promise.reject(toAppError(error)))
      // The same answer comes when it is the group that is gone.
      if (!match) void client.invalidateQueries({ queryKey: groupQuery(slug).queryKey, exact: true })
      else noteEnding(client, place, match)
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

/** Reads and writes only as the person who opened the match, whoever signed in on another tab since then. */
export function matchGateway(queryClient: QueryClient, place: MatchPlace, accountId: string): MatchGateway<InSession> {
  async function confirm(): Promise<void> {
    try {
      await confirmAccount(queryClient, accountId, null)
    } catch (error) {
      throw toSenderError(error)
    }
  }
  return createHttpMatchGateway({ ...addressOf(place), sender: { accountId, confirm } })
}

/** For whoever asks the API about the match. */
export function addressOf({ slug, sessionId, matchId }: MatchPlace) {
  return { sessionPath: sessionPathOf(slug, sessionId), matchId, receive: received }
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
  noteEnding(queryClient, place, match)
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

/** Before the match takes the place of the one on the screen: how a match ended tells who plays next. */
function noteEnding(queryClient: QueryClient, place: MatchPlace, match: ReceivedMatch): void {
  const shown = queryClient.getQueryData<ReceivedMatch | null>(matchKey(place.slug, place.sessionId, place.matchId))
  if (shown && endingOf(shown) !== endingOf(match)) outdateNextMatch(queryClient, place.slug, place.sessionId)
}

function newestOf(shown: ReceivedMatch | null | undefined, arrived: ReceivedMatch | null): ReceivedMatch | null {
  return shown && arrived ? newestMatch(shown, arrived) : arrived
}
