import { useRef, useState } from "react"
import {
  matchSchema,
  MAX_PLAYED_SECONDS,
  type Match,
  type PauseRequest,
  type ResumeRequest,
  type StartMatchRequest,
} from "@meujogo/shared"
import { queryOptions, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { ApiError, apiGet, apiWrite, mayHaveBeenWritten } from "../../lib/api-client"
import { apiQueryDefaults } from "../../lib/query-client"
import { confirmAccount, isStillSignedIn } from "../access/access-query"
import { groupQuery, isNotFound } from "../group-shell/group-queries"
import { openPauseOf, playedAt } from "./match-clock"
import { received, serverTimeAt, type Received } from "./server-clock"
import { invalidateSession, isSavingSession, refreshAfterRefusal, sessionPathOf, sessionsKey } from "./session-queries"

/** Where a match is. */
type MatchPlace = { slug: string; sessionId: string; matchId: string }

/** `null` when the session has no such match. */
export function matchQuery({ slug, sessionId, matchId }: MatchPlace) {
  return queryOptions({
    queryKey: [...sessionsKey(slug), "match", sessionId, matchId],
    queryFn: async ({ client }) => {
      try {
        return received(await apiGet(matchPathOf({ slug, sessionId, matchId }), matchSchema))
      } catch (error) {
        if (!isNotFound(error)) throw error
        // The same answer comes when it is the group that is gone.
        void client.invalidateQueries({ queryKey: groupQuery(slug).queryKey, exact: true })
        return null
      }
    },
    ...apiQueryDefaults,
    // Off by default for `networkMode: "always"`.
    refetchOnReconnect: true,
    // Until it is over, another device can pause, resume or end it at any moment.
    staleTime: ({ state }) => (state.data?.status === "finished" ? apiQueryDefaults.staleTime : 0),
  })
}

export function useStartMatch(slug: string, sessionId: string, email: string) {
  return useMatchWrite(slug, sessionId, email, (post, teams: StartMatchRequest) =>
    post(`${sessionPathOf(slug, sessionId)}/matches`, teams)
  )
}

export function useFinishMatch({ slug, sessionId, matchId }: MatchPlace, email: string) {
  return useMatchWrite(slug, sessionId, email, (post) => post(`${matchPathOf({ slug, sessionId, matchId })}/finish`))
}

type ClockTap = { pauses: boolean; tappedAtMs: number }

/** Pauses and resumes the match at the moment of the tap, however long the request takes. */
export function useMatchClock(shown: Received<Match>, place: MatchPlace, email: string) {
  const { slug, sessionId } = place
  const queryClient = useQueryClient()
  /** Of the last pause that was sent. The API tells a repeated one by it. */
  const lastPauseId = useRef<string | null>(null)
  const [failedAtMs, setFailedAtMs] = useState(0)

  async function send(post: PostMatch, { pauses, tappedAtMs }: ClockTap) {
    // The clock of the browser can stop while the phone sleeps, and the match on the screen is then in the past.
    const match = await queryClient.fetchQuery({ ...matchQuery(place), staleTime: 0 })
    if (!match) throw new ApiError(404)
    const openPause = openPauseOf(match)
    if (pauses === (openPause !== undefined)) return match

    const playedS = sendable(playedAt(match, tappedAtMs))
    if (openPause) {
      const pausedMs = serverTimeAt(match, tappedAtMs) - Date.parse(openPause.pausedAt)
      const request: ResumeRequest = {
        playedS,
        clientEventId: openPause.clientEventId,
        pausedForS: sendable(Math.floor(pausedMs / 1000)),
      }
      return post(`${matchPathOf(place)}/resume`, request)
    }
    const wasTaken = match.pauses.some(({ clientEventId }) => clientEventId === lastPauseId.current)
    if (lastPauseId.current === null || wasTaken) lastPauseId.current = crypto.randomUUID()
    const request: PauseRequest = { playedS, clientEventId: lastPauseId.current }
    return post(`${matchPathOf(place)}/pause`, request)
  }

  const change = useMatchWrite(slug, sessionId, email, async (post, tap: ClockTap) => {
    try {
      return await send(post, tap)
    } catch (error) {
      // Before the failure makes the match be read again.
      setFailedAtMs(performance.now())
      throw error
    }
  })

  // What may have worked is told by the match read after it. A refusal says something that the match does not.
  const isAnswered = change.error !== null && mayHaveBeenWritten(change.error) && shown.receivedAtMs > failedAtMs
  return {
    error: isAnswered ? null : change.error,
    toggle: () => {
      // A second tap can come before the screen is drawn again.
      if (isSavingSession(queryClient, slug)) return
      change.mutate({ pauses: openPauseOf(shown) === undefined, tappedAtMs: performance.now() })
    },
  }
}

type PostMatch = (path: string, body?: unknown) => Promise<Received<Match>>

/** A write that the API answers with the whole match. */
function useMatchWrite<Input = void>(
  slug: string,
  sessionId: string,
  email: string,
  write: (post: PostMatch, input: Input) => Promise<Received<Match>>
) {
  const queryClient = useQueryClient()

  async function post(path: string, body?: unknown) {
    // Right before each request, because what `write` reads first can take long enough for somebody else to sign in.
    await confirmAccount(queryClient, email)
    return received(await apiWrite("POST", path, matchSchema, body))
  }

  return useMutation({
    mutationKey: sessionsKey(slug),
    mutationFn: async (input: Input) => {
      const match = await write(post, input)
      await storeMatch(queryClient, { slug, sessionId, matchId: match.id }, match, email)
      return match
    },
    networkMode: "always",
    onError: (error) => refreshAfterRefusal(queryClient, slug, error),
  })
}

async function storeMatch(
  queryClient: QueryClient,
  place: MatchPlace,
  match: Received<Match>,
  sender: string
): Promise<void> {
  const { queryKey } = matchQuery(place)
  // Canceling would stop what the next account is reading.
  if (!isStillSignedIn(queryClient, sender)) return
  await queryClient.cancelQueries({ queryKey })
  if (!isStillSignedIn(queryClient, sender)) return
  queryClient.setQueryData(queryKey, match)
  invalidateSession(queryClient, place.slug, place.sessionId)
}

/** Within what the API takes, also for a match that somebody forgot to end. */
function sendable(seconds: number): number {
  return Math.min(Math.max(0, seconds), MAX_PLAYED_SECONDS)
}

function matchPathOf({ slug, sessionId, matchId }: MatchPlace): string {
  return `${sessionPathOf(slug, sessionId)}/matches/${matchId}`
}
