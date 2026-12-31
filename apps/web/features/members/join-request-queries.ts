import { groupJoinRequestsSchema, joinRequestAnswerSchema, type GroupJoinRequests } from "@meujogo/shared"
import { queryOptions, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { ApiError, apiGet, apiWrite, mayHaveBeenWritten } from "../../lib/api-client"
import { ACCESS_QUERY_KEY, apiQueryDefaults } from "../../lib/query-client"
import { AccountNotConfirmedError } from "../../lib/account-errors"
import { confirmAccount, isStillSignedIn } from "../access/access-query"
import { groupQuery, isNotFound } from "../group-shell/group-queries"
import { refreshPlayers } from "../players/player-queries"
import { membersQuery } from "./member-queries"

export type JoinRequest = GroupJoinRequests["requests"][number]

const requestsPath = (slug: string) => `/groups/${slug}/join-requests`
const requestsKey = (slug: string) => ["groups", slug, "join-requests"] as const

/** Who waits to enter the group. Only for who can answer. */
export function joinRequestsQuery(slug: string) {
  return queryOptions({
    queryKey: requestsKey(slug),
    queryFn: async ({ client }): Promise<JoinRequest[]> => {
      try {
        return await readRequests(slug)
      } catch (error) {
        // The Grupo tab also reads this, so the group itself says whether it is gone.
        if (isNotFound(error)) void client.invalidateQueries({ queryKey: groupQuery(slug).queryKey, exact: true })
        if (statusOf(error) === 403) void client.invalidateQueries({ queryKey: ACCESS_QUERY_KEY })
        throw error
      }
    },
    ...apiQueryDefaults,
    staleTime: 0,
  })
}

export type Answer = { request: JoinRequest; type: "approve" | "decline" }

/** The request is not waiting any more, and nothing tells whose answer it was. */
export class AlreadyAnsweredError extends Error {
  constructor() {
    super("The request was already answered")
    this.name = "AlreadyAnsweredError"
  }
}

export function useAnswerJoinRequest(slug: string, accountId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: requestsKey(slug),
    mutationFn: async (answer: Answer) => {
      await confirmAccount(queryClient, accountId, "O pedido não foi respondido.")
      await send(slug, answer)
      if (!isStillSignedIn(queryClient, accountId)) return
      // A read from before the answer could still arrive and bring the request back.
      await queryClient.cancelQueries({ queryKey: requestsKey(slug) })
      queryClient.setQueryData(joinRequestsQuery(slug).queryKey, (requests) =>
        requests?.filter(({ id }) => id !== answer.request.id)
      )
    },
    networkMode: "always",
    onSettled: (_output, error) => {
      // Reading again without the session would take the screen away.
      if (error instanceof AccountNotConfirmedError || statusOf(error) === 401) return
      void queryClient.invalidateQueries({ queryKey: requestsKey(slug) })
      void queryClient.invalidateQueries({ queryKey: membersQuery(slug).queryKey })
      refreshPlayers(queryClient, slug)
      if (statusOf(error) === 403) void queryClient.invalidateQueries({ queryKey: ACCESS_QUERY_KEY })
    },
  })
}

/** Read at the moment of a tap, because a second one can come before the screen is drawn again. */
export function isAnswering(queryClient: QueryClient, slug: string): boolean {
  return queryClient.isMutating({ mutationKey: requestsKey(slug) }) > 0
}

async function send(slug: string, { request, type }: Answer): Promise<void> {
  try {
    await apiWrite("POST", `${requestsPath(slug)}/${request.id}/${type}`, joinRequestAnswerSchema)
  } catch (error) {
    if (!(error instanceof Error) || !mayHaveBeenWritten(error)) throw error
    const waiting = await readRequests(slug).catch(() => null)
    if (!waiting || waiting.some(({ id }) => id === request.id)) throw error
    throw new AlreadyAnsweredError()
  }
}

async function readRequests(slug: string): Promise<JoinRequest[]> {
  return (await apiGet(requestsPath(slug), groupJoinRequestsSchema)).requests
}

function statusOf(error: unknown): number | null {
  return error instanceof ApiError ? error.status : null
}
