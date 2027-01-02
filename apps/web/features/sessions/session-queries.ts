import {
  currentSessionResponseSchema,
  matchSchema,
  sessionSchema,
  type CreateSessionRequest,
  type GameSessionStatus,
  type SaveDrawRequest,
  type SaveSetupRequest,
  type Session,
  type StartMatchRequest,
} from "@meujogo/shared"
import { withdrawActions } from "@meujogo/ui/components/ui/sonner"
import {
  queryOptions,
  useIsMutating,
  useMutation,
  useQueryClient,
  type QueryClient,
  type QueryKey,
  type UseMutationResult,
} from "@tanstack/react-query"
import { ApiError, apiGet, apiWrite, codeOf } from "../../lib/api-client"
import { received } from "../../lib/device-clock"
import { ACCESS_QUERY_KEY, apiQueryDefaults } from "../../lib/query-client"
import type { Received } from "../../lib/server-clock"
import { AccountNotConfirmedError } from "../../lib/account-errors"
import { confirmAccount, isStillSignedIn } from "../access/access-query"
import { courtsKey } from "../courts/court-queries"
import { groupQuery, isNotFound, markGroupUnavailable } from "../group-shell/group-queries"
import { refreshPlayers } from "../players/player-queries"
import { seasonsKey } from "../seasons/season-queries"
import { isOpen } from "./session-status"

/** A session as it is kept here, where the time since the last match goes on counting. */
export type TimedSession = Session & { changeover: Received<NonNullable<Session["changeover"]>> | null }

/** Reads a session at the moment that it gets here. */
export const timedSessionSchema = {
  parse(value: unknown): TimedSession {
    const session = sessionSchema.parse(value)
    return { ...session, changeover: session.changeover && received(session.changeover) }
  },
}

export const sessionsPath = (slug: string) => `/groups/${slug}/sessions`
export const sessionPathOf = (slug: string, id: string) => `${sessionsPath(slug)}/${id}`
export const sessionsKey = (slug: string) => ["groups", slug, "sessions"] as const
const sessionDetailKey = (slug: string, id: string) => [...sessionsKey(slug), "detail", id] as const
/** What the keys of all the matches of a session start with. */
export const matchesKey = (slug: string, sessionId: string) => [...sessionsKey(slug), "match", sessionId] as const
export const matchKey = (slug: string, sessionId: string, matchId: string) =>
  [...matchesKey(slug, sessionId), matchId] as const
export const attendanceKey = (slug: string, id: string) => [...sessionsKey(slug), "attendance", id] as const
export const nextMatchKey = (slug: string, id: string) => [...sessionsKey(slug), "next-match", id] as const
export const closingPreviewKey = (slug: string, id: string) => [...sessionsKey(slug), "closing-preview", id] as const
export const dayRankingKey = (slug: string, id: string) => [...sessionsKey(slug), "ranking", id] as const

/** The game of the tab Jogo, and what a new one would have. */
export function currentSessionQuery(slug: string) {
  return queryOptions({
    queryKey: [...sessionsKey(slug), "current"],
    queryFn: async ({ client }) => {
      try {
        return await apiGet(`${sessionsPath(slug)}/current`, currentSessionResponseSchema)
      } catch (error) {
        if (isNotFound(error)) await markGroupUnavailable(client, slug)
        throw error
      }
    },
    ...apiQueryDefaults,
  })
}

/** `null` when the group has no such game. */
export function sessionQuery(slug: string, id: string) {
  return queryOptions({
    queryKey: sessionDetailKey(slug, id),
    queryFn: async ({ client }) => {
      try {
        const session = await apiGet(sessionPathOf(slug, id), timedSessionSchema)
        refreshAfterClosing(client, slug, session)
        if (!isOpen(session.status)) forgetCurrentSession(client, slug)
        return session
      } catch (error) {
        if (!isNotFound(error)) throw error
        forgetCurrentSession(client, slug)
        // The same answer comes when it is the group that is gone.
        void client.invalidateQueries({ queryKey: groupQuery(slug).queryKey, exact: true })
        return null
      }
    },
    ...apiQueryDefaults,
    // Off by default for `networkMode: "always"`.
    refetchOnReconnect: true,
    // Whoever gives up leaves a team until the game starts, and from then on matches start and end all the time.
    staleTime: ({ state }) => (isMoving(state.data?.status) ? 0 : apiQueryDefaults.staleTime),
  })
}

/**
 * For a session that has just closed, here or elsewhere: takes away what could still be undone, and reads the ELO of
 * everybody and the ranking of the season again. Called before it takes the place of the open one in the cache, which is what tells that it is news.
 */
function refreshAfterClosing(client: QueryClient, slug: string, { id, status }: TimedSession): void {
  const before = client.getQueryData<TimedSession | null>(sessionDetailKey(slug, id))
  if (status !== "closed" || !before || !isOpen(before.status)) return
  withdrawActions()
  refreshPlayers(client, slug)
  void client.invalidateQueries({ queryKey: seasonsKey(slug) })
}

function isMoving(status: GameSessionStatus | undefined): boolean {
  return status === "drawn" || status === "in_progress"
}

export function useReloadSession(slug: string, id: string): () => void {
  const queryClient = useQueryClient()
  return () => void queryClient.invalidateQueries({ queryKey: sessionQuery(slug, id).queryKey })
}

export const NOT_STARTED_TEXT = "A partida não começou."
export const SETUP_NOT_SAVED_TEXT = "O preparo não foi salvo."

/** The game as it is now, for a decision that cannot rest on the one on the screen. Nothing is saved meanwhile. */
export function useRereadSession(slug: string, id: string, accountId: string, unsaved: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: sessionsKey(slug),
    mutationFn: async () => {
      // To another account the API can say that there is no such game, and the screen would go without a reason.
      await confirmAccount(queryClient, accountId, unsaved)
      return queryClient.fetchQuery({ ...sessionQuery(slug, id), staleTime: 0 })
    },
    networkMode: "always",
  })
}

/** Wherever a session is kept, without its matches. */
export function sessionKeys(slug: string, id: string): QueryKey[] {
  return [
    sessionQuery(slug, id).queryKey,
    attendanceKey(slug, id),
    nextMatchKey(slug, id),
    closingPreviewKey(slug, id),
    dayRankingKey(slug, id),
    currentSessionQuery(slug).queryKey,
  ]
}

/** For what changes the session without telling how it is now. */
export function invalidateSession(queryClient: QueryClient, slug: string, id: string): void {
  for (const queryKey of sessionKeys(slug, id)) void queryClient.invalidateQueries({ queryKey })
}

/** For a game that is over: an old answer, even while it is read again, would make the tab Jogo lead back to it. */
function forgetCurrentSession(queryClient: QueryClient, slug: string): void {
  queryClient.removeQueries({ queryKey: currentSessionQuery(slug).queryKey })
}

export function useCreateSession(slug: string, accountId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: sessionsKey(slug),
    mutationFn: async (request: CreateSessionRequest): Promise<TimedSession> => {
      await confirmAccount(queryClient, accountId, "O jogo não foi marcado.")
      const session = await apiWrite("POST", sessionsPath(slug), timedSessionSchema, request)
      // Not in `onSuccess`, which would have the account of the last render.
      if (isStillSignedIn(queryClient, accountId)) {
        queryClient.setQueryData(sessionQuery(slug, session.id).queryKey, session)
        void queryClient.invalidateQueries({ queryKey: currentSessionQuery(slug).queryKey })
      }
      return session
    },
    networkMode: "always",
    onError: (error) => {
      refreshAfterRefusal(queryClient, slug, error)
      const isCourtGone = isNotFound(error) || codeOf(error) === "venue_archived"
      if (isCourtGone) void queryClient.invalidateQueries({ queryKey: courtsKey(slug) })
    },
  })
}

export function useCancelSession(slug: string, id: string, accountId: string) {
  return useSessionWrite(slug, accountId, {
    unsaved: "O jogo não foi cancelado.",
    write: () => apiWrite("POST", `${sessionPathOf(slug, id)}/cancel`, timedSessionSchema),
  })
}

export function useSaveDraw(slug: string, id: string, accountId: string) {
  return useSessionWrite(slug, accountId, {
    unsaved: "Os times não foram salvos.",
    write: (request: SaveDrawRequest) =>
      apiWrite("PUT", `${sessionPathOf(slug, id)}/draw`, timedSessionSchema, request),
  })
}

/** The vests, the goalkeepers and the teams of the 1st match, all at once. */
export function useSaveSetup(slug: string, id: string, accountId: string) {
  return useSessionWrite(slug, accountId, {
    unsaved: SETUP_NOT_SAVED_TEXT,
    write: (request: SaveSetupRequest) =>
      apiWrite("PUT", `${sessionPathOf(slug, id)}/setup`, timedSessionSchema, request),
  })
}

/** Throws the teams away, and the session goes back to taking the attendance. */
export function useReopenSession(slug: string, id: string, accountId: string) {
  return useSessionWrite(slug, accountId, {
    unsaved: "A presença não foi reaberta.",
    write: () => apiWrite("POST", `${sessionPathOf(slug, id)}/reopen`, timedSessionSchema),
  })
}

/** Leaves the match read, for the screen that opens next. */
export function useStartMatch(slug: string, id: string, accountId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: sessionsKey(slug),
    mutationFn: async (teams: StartMatchRequest) => {
      await confirmAccount(queryClient, accountId, NOT_STARTED_TEXT)
      const match = received(await apiWrite("POST", `${sessionPathOf(slug, id)}/matches`, matchSchema, teams))
      // Not in `onSuccess`, which would have the account of the last render.
      if (isStillSignedIn(queryClient, accountId)) {
        queryClient.setQueryData(matchKey(slug, id, match.id), match)
        invalidateSession(queryClient, slug, id)
      }
      return match
    },
    networkMode: "always",
    onError: (error) => refreshAfterRefusal(queryClient, slug, error),
  })
}

/** What changes the session, or its match, without anything to fill in. */
export type SessionChange = Pick<UseMutationResult<unknown, Error, void>, "mutate" | "reset" | "isPending" | "error">

type SessionWrite<Input> = {
  /** For the notice that another account signed in. */
  unsaved: string
  write: (input: Input) => Promise<TimedSession>
}

/** A write that the API answers with the whole session. */
function useSessionWrite<Input = void>(slug: string, accountId: string, { unsaved, write }: SessionWrite<Input>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: sessionsKey(slug),
    mutationFn: async (input: Input) => {
      await confirmAccount(queryClient, accountId, unsaved)
      const session = await write(input)
      // Not in `onSuccess`, which would have the account of the last render.
      await storeSession(queryClient, slug, session, accountId)
      return session
    },
    networkMode: "always",
    onError: (error) => refreshAfterRefusal(queryClient, slug, error),
  })
}

export async function storeSession(queryClient: QueryClient, slug: string, session: TimedSession, sender: string): Promise<void> {
  const { queryKey } = sessionQuery(slug, session.id)
  // Canceling would stop what the next account is reading.
  if (!isStillSignedIn(queryClient, sender)) return
  await queryClient.cancelQueries({ queryKey })
  if (!isStillSignedIn(queryClient, sender)) return
  refreshAfterClosing(queryClient, slug, session)
  queryClient.setQueryData(queryKey, session)
  void queryClient.invalidateQueries({ queryKey: attendanceKey(slug, session.id) })
  void queryClient.invalidateQueries({ queryKey: nextMatchKey(slug, session.id) })
  if (isOpen(session.status)) void queryClient.invalidateQueries({ queryKey: currentSessionQuery(slug).queryKey })
  else forgetCurrentSession(queryClient, slug)
}

/** Read at the moment of a tap, because a second one can come before the screen is drawn again. */
export function isSavingSession(queryClient: QueryClient, slug: string): boolean {
  return queryClient.isMutating({ mutationKey: sessionsKey(slug) }) > 0
}

export function useIsSavingSession(slug: string): boolean {
  return useIsMutating({ mutationKey: sessionsKey(slug) }) > 0
}

export function refreshAfterRefusal(queryClient: QueryClient, slug: string, error: Error): void {
  // Nothing was sent.
  if (error instanceof AccountNotConfirmedError) return
  const status = error instanceof ApiError ? error.status : null
  // Without the session of the person, reading would be refused too, and that takes the screen away.
  if (status === 401) return
  void queryClient.invalidateQueries({ queryKey: sessionsKey(slug) })
  if (status === 403) void queryClient.invalidateQueries({ queryKey: ACCESS_QUERY_KEY })
}
