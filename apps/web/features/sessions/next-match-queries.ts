import {
  nextMatchSchema,
  type FormTeamRequest,
  type NextMatch,
  type QueueTeamRequest,
  type RotationRequest,
} from "@meujogo/shared"
import { queryOptions, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { MAYBE_SAVED } from "../../lib/account-errors"
import { apiGet, apiWrite } from "../../lib/api-client"
import { received } from "../../lib/device-clock"
import { apiQueryDefaults } from "../../lib/query-client"
import type { Received } from "../../lib/server-clock"
import { useDoubt } from "../../lib/use-doubt"
import { confirmAccount, isStillSignedIn } from "../access/access-query"
import { isNotFound } from "../group-shell/group-queries"
import { isSamePair, pairOf, type Pair } from "./next-match-view"
import { sessionsKey } from "./session-keys"
import {
  attendanceKey,
  nextMatchKey,
  NOT_STARTED_TEXT,
  refreshAfterRefusal,
  sessionPathOf,
  sessionQuery,
  type TimedSession,
} from "./session-queries"

/** What comes next, as it is kept here, where the changeover goes on counting. */
export type TimedNextMatch = Received<NextMatch>

/** The session and what comes next in it, which are read apart. */
export type NextMatchAnswers = {
  session: TimedSession | null
  next: TimedNextMatch | undefined
  /** Of the two teams that were asked for. */
  goals: NextMatch["goals"]
}

const timedNextMatchSchema = {
  parse(value: unknown): TimedNextMatch {
    return received(nextMatchSchema.parse(value))
  },
}

export function nextMatchQuery(slug: string, id: string) {
  return queryOptions({
    queryKey: nextMatchKey(slug, id),
    queryFn: async ({ client }) => {
      try {
        return await apiGet(`${sessionPathOf(slug, id)}/next-match`, timedNextMatchSchema)
      } catch (error) {
        if (isNotFound(error)) void client.invalidateQueries({ queryKey: sessionQuery(slug, id).queryKey })
        throw error
      }
    },
    ...apiQueryDefaults,
    // Off by default for `networkMode: "always"`.
    refetchOnReconnect: true,
    // Any other device can choose, or start the match, at any moment.
    staleTime: 0,
    structuralSharing: (shown, read) => newestOf(shown as TimedNextMatch | undefined, read as TimedNextMatch),
  })
}

/** The answers from before a correction, with how many reads had failed by then. */
const outdated = new WeakMap<TimedNextMatch, number>()

/** After a correction, which can change who plays next. It is still to be read again. */
export function outdateNextMatch(queryClient: QueryClient, slug: string, id: string): void {
  const { queryKey } = nextMatchQuery(slug, id)
  // No screen waits for it, and it would pass for an answer from after the correction.
  void queryClient.cancelQueries({ queryKey, exact: true, type: "inactive" })
  const state = queryClient.getQueryState(queryKey)
  if (state?.data) outdated.set(state.data, state.errorUpdateCount)
}

/** What comes next, and whether it is from before a correction. That no longer counts once the read of now fails. */
export function useNextMatchNews(slug: string, id: string, { enabled }: { enabled: boolean }) {
  const { data, isFetching, failureCount, errorUpdateCount } = useQuery({ ...nextMatchQuery(slug, id), enabled })
  const isReading = isFetching && failureCount === 0
  return { data, isOutdated: isReading && data !== undefined && outdated.get(data) === errorUpdateCount }
}

/** What comes next, with who can defend each goal when these two teams play. */
export function nextGoalsQuery(slug: string, id: string, { teamAId, teamBId }: Pair) {
  const teams = new URLSearchParams({ teamAId, teamBId }).toString()
  return queryOptions({
    queryKey: [...nextMatchKey(slug, id), "goals", teamAId, teamBId],
    queryFn: () => apiGet(`${sessionPathOf(slug, id)}/next-match?${teams}`, timedNextMatchSchema),
    ...apiQueryDefaults,
    staleTime: 0,
  })
}

/** Answers can arrive in another order than the server gave them. */
function newestOf(shown: TimedNextMatch | undefined, arrived: TimedNextMatch): TimedNextMatch {
  return shown && Date.parse(arrived.serverNow) < Date.parse(shown.serverNow) ? shown : arrived
}

/** What is about to be played as it is now, because it cannot start from the one on the screen. Nothing is saved. */
export function useRereadNextMatch(slug: string, id: string, accountId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: sessionsKey(slug),
    mutationFn: async (pair: Pair): Promise<NextMatchAnswers> => {
      await confirmAccount(queryClient, accountId, NOT_STARTED_TEXT)
      // A read that has already started can be from before what changed.
      await queryClient.cancelQueries({ queryKey: sessionQuery(slug, id).queryKey })
      await queryClient.cancelQueries({ queryKey: nextMatchKey(slug, id) })
      const [session] = await Promise.all([
        queryClient.fetchQuery({ ...sessionQuery(slug, id), staleTime: 0 }),
        queryClient.fetchQuery(nextMatchQuery(slug, id)),
      ])
      // Not what the read brought, which can be older than what is kept.
      const next = queryClient.getQueryData(nextMatchQuery(slug, id).queryKey)
      const isChosen = next && isSamePair(pairOf(next, pair), pair) && !isSamePair(pairOf(next, null), pair)
      const { goals = null } = (isChosen ? await queryClient.fetchQuery(nextGoalsQuery(slug, id, pair)) : next) ?? {}
      return { session, next, goals }
    },
    networkMode: "always",
  })
}

/** After a draw, which team receives the queue. */
export function useChooseQueueTeam(slug: string, id: string, accountId: string) {
  return useNextMatchWrite(slug, id, accountId, {
    unsaved: "O time que recebe a fila não mudou.",
    write: ({ matchId, ...request }: QueueTeamRequest & OfMatch) =>
      apiWrite("PUT", `${sessionPathOf(slug, id)}/matches/${matchId}/queue-team`, timedNextMatchSchema, request),
  })
}

export function useApplyRotation(slug: string, id: string, accountId: string) {
  return useNextMatchWrite(slug, id, accountId, {
    unsaved: "O rodízio não foi feito.",
    write: ({ matchId, ...request }: RotationRequest & OfMatch) =>
      apiWrite("POST", `${sessionPathOf(slug, id)}/matches/${matchId}/rotation`, timedNextMatchSchema, request),
  })
}

export function useFormTeam(slug: string, id: string, accountId: string) {
  return useNextMatchWrite(slug, id, accountId, {
    unsaved: "O time não foi formado.",
    write: (request: FormTeamRequest) =>
      apiWrite("POST", `${sessionPathOf(slug, id)}/teams`, timedNextMatchSchema, request),
  })
}

/** The match that the choice is about, which has to be the last one. */
type OfMatch = { matchId: string }

type NextMatchWrite<Input> = {
  /** For the notice that another account signed in. */
  unsaved: string
  write: (input: Input) => Promise<TimedNextMatch>
}

/** A write that the API answers with what comes next. It ends once the teams that it changed are read again. */
function useNextMatchWrite<Input>(slug: string, id: string, accountId: string, { unsaved, write }: NextMatchWrite<Input>) {
  const queryClient = useQueryClient()
  const { isInDoubt, noteTry } = useDoubt()
  const writing = useMutation({
    mutationKey: sessionsKey(slug),
    mutationFn: async (input: Input) => {
      await confirmAccount(queryClient, accountId, isInDoubt ? MAYBE_SAVED : unsaved)
      const next = await write(input)
      // Not in `onSuccess`, which would have the account of the last render.
      await storeNextMatch(queryClient, slug, id, next, accountId)
      return next
    },
    networkMode: "always",
    onSuccess: () => noteTry(null),
    onError: (error) => {
      noteTry(error)
      refreshAfterRefusal(queryClient, slug, error)
    },
  })
  return { ...writing, isInDoubt }
}

async function storeNextMatch(
  queryClient: QueryClient,
  slug: string,
  id: string,
  next: TimedNextMatch,
  sender: string
): Promise<void> {
  const { queryKey } = nextMatchQuery(slug, id)
  // Canceling would stop what the next account is reading.
  if (!isStillSignedIn(queryClient, sender)) return
  const wasReading = queryClient.isFetching({ queryKey }) > 0
  await queryClient.cancelQueries({ queryKey })
  if (!isStillSignedIn(queryClient, sender)) return
  queryClient.setQueryData(queryKey, (shown) => newestOf(shown, next))
  // It could have brought what another device did after this answer.
  if (wasReading) void queryClient.invalidateQueries({ queryKey })
  void queryClient.invalidateQueries({ queryKey: attendanceKey(slug, id) })
  await queryClient.invalidateQueries({ queryKey: sessionQuery(slug, id).queryKey })
}
