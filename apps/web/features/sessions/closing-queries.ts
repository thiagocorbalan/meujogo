import { closingPreviewSchema, type CloseSessionRequest, type ClosingPreview, type PlayerIdentity, type Session } from "@meujogo/shared"
import { queryOptions, skipToken, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { AccountChangedError, MAYBE_SAVED } from "../../lib/account-errors"
import { apiGet, apiWrite } from "../../lib/api-client"
import { mayHaveClosed } from "../../lib/closing-doubt"
import { ACCESS_QUERY_KEY, apiQueryDefaults } from "../../lib/query-client"
import { readAgain } from "../../lib/read-again"
import { wasRead } from "../../lib/use-doubt"
import { confirmAccount, isStillSignedIn } from "../access/access-query"
import { statusOf, unratedPlayersKey } from "../players/player-queries"
import { sessionsKey } from "./session-keys"
import {
  closingPreviewKey,
  refreshAfterRefusal,
  sessionPathOf,
  sessionQuery,
  storeSession,
  timedSessionSchema,
  type TimedSession,
} from "./session-queries"

const previewPath = (slug: string, id: string) => `${sessionPathOf(slug, id)}/closing-preview`

/** What closing the session would save now. Never kept, because any correction changes it. */
export function closingPreviewQuery(slug: string, id: string) {
  return queryOptions({
    queryKey: closingPreviewKey(slug, id),
    queryFn: async ({ client, signal }) => {
      try {
        const preview = await apiGet(previewPath(slug, id), closingPreviewSchema)
        // Another read took the place of this one, and would lose the session that it is reading.
        signal.throwIfAborted()
        await knowTeams(client, slug, id, preview)
        return preview
      } catch (error) {
        refreshWhatRefused(client, slug, id, error)
        throw error
      }
    },
    ...apiQueryDefaults,
    staleTime: 0,
    gcTime: 0,
  })
}

/** The table takes the names of the teams from the session, and would leave out one that was formed since it was read. */
async function knowTeams(client: QueryClient, slug: string, id: string, { standings }: ClosingPreview): Promise<void> {
  const query = sessionQuery(slug, id)
  const isKnownIn = (session: Session | null | undefined) =>
    standings.every(({ teamId }) => session?.teams.some((team) => team.id === teamId))
  if (isKnownIn(client.getQueryData(query.queryKey))) return
  // The preview is what is tried again.
  const session = await readAgain(client, { ...query, retry: false })
  if (!isKnownIn(session)) throw new Error("The ranking has a team that the session does not have")
}

/** The preview is refused for how the session, or the role, is now. */
function refreshWhatRefused(client: QueryClient, slug: string, id: string, error: unknown): void {
  if (statusOf(error) === 409) void client.invalidateQueries({ queryKey: sessionQuery(slug, id).queryKey })
  rereadRefusedAccess(client, error)
}

function rereadRefusedAccess(client: QueryClient, error: unknown): void {
  if (statusOf(error) === 403) void client.invalidateQueries({ queryKey: ACCESS_QUERY_KEY })
}

/** Who played in the session and is not rated yet, for who can rate. */
export function unratedPlayersQuery(slug: string, id: string) {
  return queryOptions({
    queryKey: [...unratedPlayersKey(slug), id],
    // As every list of players is kept.
    queryFn: async ({ client }): Promise<{ players: PlayerIdentity[] }> => {
      try {
        const { unratedPlayers = [] } = await apiGet(previewPath(slug, id), closingPreviewSchema)
        return { players: unratedPlayers }
      } catch (error) {
        rereadRefusedAccess(client, error)
        throw error
      }
    },
    ...apiQueryDefaults,
  })
}

const NOT_CLOSED_TEXT = "A sessão não foi encerrada."

/**
 * With the ranking that the person confirmed, refused when it is not the one of now. Closing it again answers with what
 * was saved, so any try can be repeated.
 */
export function useCloseSession(slug: string, id: string, accountId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: sessionsKey(slug),
    mutationFn: async (request: CloseSessionRequest) => {
      const isInDoubt = queryClient.getQueryData<ClosingOutcome>(outcomeKey(id)) === "in_doubt"
      await confirmAccount(queryClient, accountId, isInDoubt ? MAYBE_SAVED : NOT_CLOSED_TEXT)
      const session = await closeSession(queryClient, { slug, id, accountId, isInDoubt }, request)
      // Not in `onSuccess`, because the screen that asked can be gone by then.
      if (!isStillSignedIn(queryClient, accountId)) return
      await storeSession(queryClient, slug, session, accountId)
    },
    networkMode: "always",
    onError: (error) => {
      if (wasRead(error)) noteOutcome(queryClient, id, "settled")
      refreshAfterRefusal(queryClient, slug, error)
    },
  })
}

type Closing = {
  slug: string
  id: string
  accountId: string
  /** Whether an earlier try got no answer. */
  isInDoubt: boolean
}

async function closeSession(
  queryClient: QueryClient,
  closing: Closing,
  request: CloseSessionRequest
): Promise<TimedSession> {
  const { slug, id } = closing
  try {
    const session = await apiWrite("POST", `${sessionPathOf(slug, id)}/close`, timedSessionSchema, request)
    noteClosed(queryClient, closing)
    return session
  } catch (error) {
    if (!(error instanceof Error) || !mayHaveClosed(error) || !isStillSignedIn(queryClient, closing.accountId)) throw error
    // Before looking, because it can be another read, much later, that finds the session closed.
    noteOutcome(queryClient, id, "in_doubt")
    const session = await findSession(queryClient, closing)
    if (session?.status !== "closed") throw error
    noteClosed(queryClient, { ...closing, isInDoubt: true })
    return session
  }
}

/** After a doubt the reminder can already have been open, over a session that another read found closed. */
function noteClosed(queryClient: QueryClient, { id, accountId, isInDoubt }: Closing): void {
  if (!isStillSignedIn(queryClient, accountId)) return
  const wasReminded = isInDoubt && queryClient.getQueryData<ClosingOutcome>(outcomeKey(id)) === "settled"
  if (!wasReminded) noteOutcome(queryClient, id, "due")
}

/** The session as it is now, or `null` when that cannot be known. */
async function findSession(queryClient: QueryClient, { slug, id, accountId }: Closing): Promise<TimedSession | null> {
  try {
    await confirmAccount(queryClient, accountId, MAYBE_SAVED)
    return await readAgain(queryClient, sessionQuery(slug, id))
  } catch (error) {
    if (error instanceof AccountChangedError) throw error
    return null
  }
}

/**
 * What came out of closing the session here: `in_doubt` after a try that got no answer, `due` once it is closed and the
 * person is still to be reminded of who is not rated, and `settled` when there is nothing else to tell.
 */
type ClosingOutcome = "in_doubt" | "due" | "settled"

/** Kept outside the screen, because who closes the session can be led to another one before the answer. */
const outcomeKey = (id: Session["id"]) => ["closing-outcome", id]

function noteOutcome(queryClient: QueryClient, id: Session["id"], outcome: ClosingOutcome): void {
  // Finding out that the session was closed can take longer than a query without a screen lasts.
  queryClient.setQueryDefaults(outcomeKey(id), { gcTime: Infinity })
  queryClient.setQueryData<ClosingOutcome>(outcomeKey(id), outcome)
}

export function useClosingOutcome(id: Session["id"]) {
  const queryClient = useQueryClient()
  const { data: outcome = "settled" } = useQuery<ClosingOutcome>({ queryKey: outcomeKey(id), queryFn: skipToken })
  return { outcome, settle: () => noteOutcome(queryClient, id, "settled") }
}
