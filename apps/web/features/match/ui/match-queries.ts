import { matchSchema, type StartMatchRequest } from "@meujogo/shared"
import { queryOptions, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { apiWrite } from "../../../lib/api-client"
import { apiQueryDefaults } from "../../../lib/query-client"
import { confirmAccount, isStillSignedIn } from "../../access/access-query"
import { groupQuery } from "../../group-shell/group-queries"
import { deviceNow, received } from "../../sessions/server-clock"
import { invalidateSession, refreshAfterRefusal, sessionPathOf, sessionsKey } from "../../sessions/session-queries"
import { createHttpMatchGateway } from "../adapters/http-match-gateway"
import type { MatchGateway, ReceivedMatch } from "../application/match-gateway"
import { newestMatch } from "../application/newest-match"
import { toAppError, toSenderError } from "./match-errors"

export type MatchPlace = { slug: string; sessionId: string; matchId: string }

/** `null` when the session has no such match. */
export function matchQuery(place: MatchPlace) {
  const { slug, sessionId, matchId } = place
  return queryOptions({
    queryKey: [...sessionsKey(slug), "match", sessionId, matchId],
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
export function matchGateway(queryClient: QueryClient, place: MatchPlace, email: string): MatchGateway {
  return gatewayOf(place, async () => {
    try {
      await confirmAccount(queryClient, email)
    } catch (error) {
      throw toSenderError(error)
    }
  })
}

function gatewayOf({ slug, sessionId, matchId }: MatchPlace, confirmSender: () => Promise<void>): MatchGateway {
  return createHttpMatchGateway({
    path: `${sessionPathOf(slug, sessionId)}/matches/${matchId}`,
    now: deviceNow,
    confirmSender,
  })
}

export function useStartMatch(slug: string, sessionId: string, email: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: sessionsKey(slug),
    mutationFn: async (teams: StartMatchRequest) => {
      await confirmAccount(queryClient, email)
      const match = received(await apiWrite("POST", `${sessionPathOf(slug, sessionId)}/matches`, matchSchema, teams))
      await storeMatch(queryClient, { slug, sessionId, matchId: match.id }, match, email)
      return match
    },
    networkMode: "always",
    onError: (error) => refreshAfterRefusal(queryClient, slug, error),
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
  await queryClient.cancelQueries({ queryKey })
  if (!isStillSignedIn(queryClient, sender)) return
  queryClient.setQueryData(queryKey, (shown) => newestOf(shown, match))
  invalidateSession(queryClient, place.slug, place.sessionId)
}

function newestOf(shown: ReceivedMatch | null | undefined, arrived: ReceivedMatch | null): ReceivedMatch | null {
  return shown && arrived ? newestMatch(shown, arrived) : arrived
}
