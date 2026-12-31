import {
  inviteOptionsSchema,
  inviteTokenSchema,
  invitedGroupSchema,
  joinGroupResultSchema,
  meSchema,
  myJoinRequestsSchema,
  updateMeRequestSchema,
  type InviteOptions,
  type JoinGroupRequest,
  type JoinGroupResult,
  type MyJoinRequests,
} from "@meujogo/shared"
import { queryOptions, useMutation, useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query"
import { useState } from "react"
import { ApiError, apiGet, apiWrite, codeOf, isSessionOver, mayHaveBeenWritten } from "../../lib/api-client"
import { ACCESS_QUERY_KEY, apiQueryDefaults } from "../../lib/query-client"
import { AccountNotConfirmedError, withoutAccountChange } from "../../lib/account-errors"
import { accessQuery, confirmAccount, isStillSignedIn, rereadAccess } from "../access/access-query"

/** Why an invite does not open, in the words of the API. */
export type ClosedReason = "invite_expired" | "group_unavailable"

export function closedReasonOf(error: unknown): ClosedReason | null {
  if (!(error instanceof ApiError)) return null
  return error.code === "invite_expired" || error.code === "group_unavailable" ? error.code : null
}

/** What anyone with the link can see. */
export function invitedGroupQuery(token: string) {
  return queryOptions({
    queryKey: ["invited-group", token],
    queryFn: () => apiGet(apiPath(token), invitedGroupSchema),
    ...apiQueryDefaults,
    refetchOnWindowFocus: false,
  })
}

const optionsKey = (token: string) => ["invite-options", token] as const

/** What the signed-in person can do with the link. Always read again, because it changes behind the screen. */
export function inviteOptionsQuery(token: string) {
  return queryOptions({
    queryKey: optionsKey(token),
    queryFn: () => apiGet(`${apiPath(token)}/options`, inviteOptionsSchema),
    ...apiQueryDefaults,
    staleTime: 0,
  })
}

/** For a change in how a group looks from outside, which the links already opened here would still show as it was. */
export function forgetInvitedGroups(client: QueryClient): void {
  client.removeQueries({ queryKey: ["invited-group"] })
  client.removeQueries({ queryKey: ["invite-options"] })
}

const ACCOUNT_KEY = ["me"] as const

export const accountQuery = queryOptions({
  queryKey: ACCOUNT_KEY,
  queryFn: () => apiGet("/me", meSchema),
  ...apiQueryDefaults,
  staleTime: 0,
})

export function useSaveAccountName(accountId: string) {
  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationFn: async (typed: string) => {
      const request = updateMeRequestSchema.parse({ name: typed })
      await confirmAccount(queryClient, accountId, "O nome não foi salvo.")
      const account = await apiWrite("PATCH", "/me", meSchema, request)
      if (!isStillSignedIn(queryClient, accountId)) return
      // A read from before the name could still arrive and ask for it again.
      await queryClient.cancelQueries({ queryKey: ACCOUNT_KEY })
      queryClient.setQueryData(accountQuery.queryKey, account)
      void queryClient.invalidateQueries({ queryKey: ACCESS_QUERY_KEY })
    },
    networkMode: "always",
    onError: (error) => leaveIfSessionIsOver(queryClient, error),
  })
  return withoutAccountChange(mutation)
}

const joinKey = (token: string) => ["join", token] as const

/** Sends the choice. When it fails, it only ends after the invite was read again: the choice may be in already. */
export function useJoin(token: string, accountId: string) {
  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationKey: joinKey(token),
    mutationFn: async (request: JoinGroupRequest): Promise<JoinGroupResult> => {
      await confirmAccount(queryClient, accountId, "A entrada no grupo não foi enviada.")
      return apiWrite("POST", `${apiPath(token)}/join`, joinGroupResultSchema, request)
    },
    networkMode: "always",
    onError: async (error) => {
      if (error instanceof AccountNotConfirmedError) return
      leaveIfSessionIsOver(queryClient, error)
      if (codeOf(error) === "account_name_required") await queryClient.invalidateQueries({ queryKey: ACCOUNT_KEY })
      const isRefusedByState = error instanceof ApiError && (error.status === 409 || error.status === 410)
      if (isRefusedByState || mayHaveBeenWritten(error)) await queryClient.invalidateQueries({ queryKey: optionsKey(token) })
    },
  })
  return withoutAccountChange(mutation)
}

/** Read at the moment of a tap, because a second one can come before the screen is drawn again. */
export function isJoining(queryClient: QueryClient, token: string): boolean {
  return queryClient.isMutating({ mutationKey: joinKey(token) }) > 0
}

export type Settled = JoinGroupResult

/** Where who already chose belongs, instead of the invite. */
export function settledOf(options: InviteOptions | undefined): Settled | null {
  if (options?.situation === "member") return { status: "active", slug: options.slug }
  if (options?.situation === "pending") return { status: "pending", groupId: options.groupId }
  return null
}

export type OpenOptions = Extract<InviteOptions, { players: unknown }>

/** What is left to choose from, for who is not settled yet. */
export function openOptionsOf(options: InviteOptions): OpenOptions | null {
  return "players" in options ? options : null
}

/**
 * Whether the data was read since the screen opened. Before that, it is from the cache, and can be from before
 * an answer of the organizer. React Query counts a failed reading as a fetch, so its own flag is not enough.
 */
export function useIsReadHere(queryKey: QueryKey, { isFetchedAfterMount }: { isFetchedAfterMount: boolean }): boolean {
  const queryClient = useQueryClient()
  const countReadings = () => queryClient.getQueryState(queryKey)?.dataUpdateCount ?? 0
  const [readBefore] = useState(countReadings)
  return isFetchedAfterMount && countReadings() > readBefore
}

type MyJoinRequest = MyJoinRequests["requests"][number]

const JOIN_REQUESTS_KEY = ["my-join-requests"] as const

/** The requests of the person that wait for an answer or were declined. */
export const myJoinRequestsQuery = queryOptions({
  queryKey: JOIN_REQUESTS_KEY,
  queryFn: readMyJoinRequests,
  ...apiQueryDefaults,
  staleTime: 0,
})

export type RequestStatus =
  | { status: "pending" | "declined"; group: MyJoinRequest["group"] }
  | { status: "approved"; slug: string }
  | { status: "gone" }

/** What became of the request to enter a group. It does not need the link, which may not be valid any more. */
export function requestStatusQuery(groupId: string) {
  return queryOptions({
    queryKey: [...JOIN_REQUESTS_KEY, groupId],
    queryFn: async ({ client }): Promise<RequestStatus> => {
      const request = (await readMyJoinRequests()).find((each) => each.groupId === groupId)
      if (request) return { status: request.status, group: request.group }
      // Only after the requests: one that is approved leaves them and enters the groups at once.
      const access = await rereadAccess(client)
      if (access.status === "signed_out") throw new ApiError(401)
      const group = access.groups.find(({ id }) => id === groupId)
      return group ? { status: "approved", slug: group.slug } : { status: "gone" }
    },
    ...apiQueryDefaults,
    staleTime: 0,
  })
}

/** Leaves the group ready to open: in the list, and without what was read of it from outside. */
export async function prepareGroup(client: QueryClient, slug: string): Promise<boolean> {
  const access = await rereadAccess(client)
  client.removeQueries({ queryKey: ["groups", slug] })
  return access.status === "signed_in"
}

async function readMyJoinRequests(): Promise<MyJoinRequest[]> {
  return (await apiGet("/me/join-requests", myJoinRequestsSchema)).requests
}

/** A token that cannot be one is not worth a request. */
function apiPath(token: string): string {
  if (!inviteTokenSchema.safeParse(token).success) throw new ApiError(410, "invite_expired")
  return `/invites/${token}`
}

/** The gate of the app takes the person to the sign-in, which comes back to the invite. */
function leaveIfSessionIsOver(client: QueryClient, error: unknown): void {
  if (isSessionOver(error)) void client.invalidateQueries({ queryKey: accessQuery.queryKey })
}
