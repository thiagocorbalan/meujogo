import {
  currentSessionResponseSchema,
  sessionSchema,
  type CreateSessionRequest,
  type Session,
} from "@meujogo/shared"
import { queryOptions, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { ApiError, apiGet, apiWrite, codeOf } from "../../lib/api-client"
import { ACCESS_QUERY_KEY, apiQueryDefaults } from "../../lib/query-client"
import { AccountNotConfirmedError, confirmAccount } from "../access/access-query"
import { courtsKey } from "../courts/court-queries"
import { groupQuery, isNotFound, markGroupUnavailable } from "../group-shell/group-queries"
import { isOpen } from "./session-status"

export const sessionsPath = (slug: string) => `/groups/${slug}/sessions`
export const sessionsKey = (slug: string) => ["groups", slug, "sessions"] as const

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
        const session = await apiGet(`${sessionsPath(slug)}/${id}`, sessionSchema)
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
  })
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
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: sessionsKey(slug),
    mutationFn: async (): Promise<Session> => {
      await confirmAccount(queryClient, email)
      return apiWrite("POST", `${sessionsPath(slug)}/${id}/cancel`, sessionSchema)
    },
    networkMode: "always",
    onSuccess: async (session) => {
      const { queryKey } = sessionQuery(slug, id)
      await queryClient.cancelQueries({ queryKey })
      queryClient.setQueryData(queryKey, session)
      forgetCurrentSession(queryClient, slug)
    },
    onError: (error) => refreshAfterRefusal(queryClient, slug, error),
  })
}

/** Read at the moment of a tap, because a second one can come before the screen is drawn again. */
export function isSavingSession(queryClient: QueryClient, slug: string): boolean {
  return queryClient.isMutating({ mutationKey: sessionsKey(slug) }) > 0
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
