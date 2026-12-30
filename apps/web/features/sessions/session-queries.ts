import {
  currentSessionResponseSchema,
  sessionSchema,
  type CreateSessionRequest,
  type SaveDrawRequest,
  type SaveSetupRequest,
  type Session,
} from "@meujogo/shared"
import { queryOptions, useIsMutating, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { ApiError, apiGet, apiWrite, codeOf } from "../../lib/api-client"
import { ACCESS_QUERY_KEY, apiQueryDefaults } from "../../lib/query-client"
import { AccountNotConfirmedError, confirmAccount, isStillSignedIn } from "../access/access-query"
import { courtsKey } from "../courts/court-queries"
import { groupQuery, isNotFound, markGroupUnavailable } from "../group-shell/group-queries"
import { isOpen } from "./session-status"

export const sessionsPath = (slug: string) => `/groups/${slug}/sessions`
export const sessionPathOf = (slug: string, id: string) => `${sessionsPath(slug)}/${id}`
export const sessionsKey = (slug: string) => ["groups", slug, "sessions"] as const
export const attendanceKey = (slug: string, id: string) => [...sessionsKey(slug), "attendance", id] as const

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
    queryKey: [...sessionsKey(slug), "detail", id],
    queryFn: async ({ client }) => {
      try {
        const session = await apiGet(sessionPathOf(slug, id), sessionSchema)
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
    // Whoever gives up leaves a team, and that happens all the time until the game starts.
    staleTime: ({ state }) => (state.data?.status === "drawn" ? 0 : apiQueryDefaults.staleTime),
  })
}

export function useReloadSession(slug: string, id: string): () => void {
  const queryClient = useQueryClient()
  return () => void queryClient.invalidateQueries({ queryKey: sessionQuery(slug, id).queryKey })
}

/** For a game that is over: an old answer, even while it is read again, would make the tab Jogo lead back to it. */
function forgetCurrentSession(queryClient: QueryClient, slug: string): void {
  queryClient.removeQueries({ queryKey: currentSessionQuery(slug).queryKey })
}

export function useCreateSession(slug: string, email: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: sessionsKey(slug),
    mutationFn: async (request: CreateSessionRequest): Promise<Session> => {
      await confirmAccount(queryClient, email)
      return apiWrite("POST", sessionsPath(slug), sessionSchema, request)
    },
    networkMode: "always",
    onSuccess: (session) => {
      queryClient.setQueryData(sessionQuery(slug, session.id).queryKey, session)
      void queryClient.invalidateQueries({ queryKey: currentSessionQuery(slug).queryKey })
    },
    onError: (error) => {
      refreshAfterRefusal(queryClient, slug, error)
      const isCourtGone = isNotFound(error) || codeOf(error) === "venue_archived"
      if (isCourtGone) void queryClient.invalidateQueries({ queryKey: courtsKey(slug) })
    },
  })
}

export function useCancelSession(slug: string, id: string, email: string) {
  return useSessionWrite(slug, email, () => apiWrite("POST", `${sessionPathOf(slug, id)}/cancel`, sessionSchema))
}

export function useSaveDraw(slug: string, id: string, email: string) {
  return useSessionWrite(slug, email, (request: SaveDrawRequest) =>
    apiWrite("PUT", `${sessionPathOf(slug, id)}/draw`, sessionSchema, request)
  )
}

/** The vests, the goalkeepers and the teams of the 1st match, all at once. */
export function useSaveSetup(slug: string, id: string, email: string) {
  return useSessionWrite(slug, email, (request: SaveSetupRequest) =>
    apiWrite("PUT", `${sessionPathOf(slug, id)}/setup`, sessionSchema, request)
  )
}

/** Throws the teams away, and the session goes back to taking the attendance. */
export function useReopenSession(slug: string, id: string, email: string) {
  return useSessionWrite(slug, email, () => apiWrite("POST", `${sessionPathOf(slug, id)}/reopen`, sessionSchema))
}

/** What changes the session without anything to fill in. */
export type SessionChange = ReturnType<typeof useCancelSession>

/** A write that the API answers with the whole session. */
function useSessionWrite<Input = void>(slug: string, email: string, write: (input: Input) => Promise<Session>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: sessionsKey(slug),
    mutationFn: async (input: Input) => {
      await confirmAccount(queryClient, email)
      const session = await write(input)
      // Not in `onSuccess`, which would have the account of the last render.
      await storeSession(queryClient, slug, session, email)
      return session
    },
    networkMode: "always",
    onError: (error) => refreshAfterRefusal(queryClient, slug, error),
  })
}

async function storeSession(queryClient: QueryClient, slug: string, session: Session, sender: string): Promise<void> {
  const { queryKey } = sessionQuery(slug, session.id)
  // Canceling would stop what the next account is reading.
  if (!isStillSignedIn(queryClient, sender)) return
  await queryClient.cancelQueries({ queryKey })
  if (!isStillSignedIn(queryClient, sender)) return
  queryClient.setQueryData(queryKey, session)
  void queryClient.invalidateQueries({ queryKey: attendanceKey(slug, session.id) })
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
