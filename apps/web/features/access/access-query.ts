import { groupListSchema, type GroupSummary } from "@meujogo/shared"
import { queryOptions, useQuery, type QueryClient } from "@tanstack/react-query"
import { AccountChangedError, AccountNotConfirmedError } from "../../lib/account-errors"
import { dismissNoticesOfOthers } from "../../lib/account-notice"
import { ApiError, apiGet, reach } from "../../lib/api-client"
import { authClient } from "../../lib/auth-client"
import { ACCESS_QUERY_KEY, apiQueryDefaults } from "../../lib/query-client"
import type { Access, Account, SettledAccess } from "./resolve-redirect"

export const accessQuery = queryOptions({
  queryKey: ACCESS_QUERY_KEY,
  queryFn: async ({ client }) => {
    const access = await fetchAccess()
    if (access.status === "signed_in") dropDataOfOthers(client, access.account.id)
    return access
  },
  ...apiQueryDefaults,
})

/** Older than any answer of the API. */
const RESTORED_AT = 0

export function useAccess() {
  const query = useQuery(accessQuery)
  const access: Access = query.data ?? { status: query.isError ? "error" : "loading" }
  return {
    access,
    updatedAt: query.dataUpdatedAt,
    /** The API has already said who it is, in this document. */
    isConfirmed: query.dataUpdatedAt > RESTORED_AT,
    hasFailed: query.errorUpdateCount > 0,
    isReloading: query.isFetching,
    reload: () => void query.refetch(),
  }
}

/** Reads the access now, and not through a read that started before what changed it. */
export async function rereadAccess(client: QueryClient): Promise<SettledAccess> {
  await client.cancelQueries({ queryKey: accessQuery.queryKey })
  return client.fetchQuery({ ...accessQuery, staleTime: 0 })
}

/** Puts what the API answered about a group in the list, and drops a read of the list that started before it. */
export async function storeGroup(client: QueryClient, id: string, changes: Partial<GroupSummary>): Promise<void> {
  const { queryKey } = accessQuery
  const wasReading = client.isFetching({ queryKey }) > 0
  await client.cancelQueries({ queryKey })
  // Without the slug, the one in the list is not any newer than it was.
  const updatedAt = changes.slug === undefined ? client.getQueryState(queryKey)?.dataUpdatedAt : undefined
  client.setQueryData(
    queryKey,
    (access) =>
      access?.status === "signed_in"
        ? { ...access, groups: access.groups.map((group) => (group.id === id ? { ...group, ...changes } : group)) }
        : access,
    { updatedAt }
  )
  if (wasReading) void client.invalidateQueries({ queryKey })
}

/** Who the data in the cache belongs to. It outlives a sign-out, after which somebody else can sign in. */
const dataOwners = new WeakMap<QueryClient, string>()

function dropDataOfOthers(client: QueryClient, accountId: string): void {
  const owner = dataOwners.get(client)
  if (owner !== undefined && owner !== accountId) {
    client.removeQueries({ predicate: ({ queryKey }) => queryKey[0] !== ACCESS_QUERY_KEY[0] })
    // What is on its way goes on, but does not show as pending, nor holds what the next account does.
    client.getMutationCache().clear()
    dismissNoticesOfOthers()
  }
  dataOwners.set(client, accountId)
}

/**
 * Before a write: the cookie is of whoever signed in last, on any tab, and would sign what another person
 * filled in. An answer without an account does not tell whose cookie it is, so it counts as a session over.
 * In a mutation, `unsaved` goes to the notice that the account changed. It is `null` when there is none to give.
 * `onOther` runs as soon as the session is known not to be of the account, before the access is read again.
 */
export async function confirmAccount(
  client: QueryClient,
  accountId: string,
  unsaved: string | null,
  onOther?: () => Promise<void>
): Promise<void> {
  let current: string | null
  try {
    current = await readSessionAccountId()
  } catch (error) {
    throw new AccountNotConfirmedError(error)
  }
  if (current === accountId) return
  await onOther?.()
  // With the code of the API, because an error without one counts as a write that may have worked.
  if (current === null) throw new ApiError(401, "unauthenticated")
  await client.invalidateQueries({ queryKey: accessQuery.queryKey })
  throw new AccountChangedError(unsaved)
}

/** For a write in steps: called again right before each one, because the ones before it take time. */
export type ConfirmAccount = (unsaved: string) => Promise<void>

/** What the API answered to one person has their own data, and is not for who signed in after them. */
export function isStillSignedIn(client: QueryClient, accountId: string): boolean {
  return signedInAccount(client)?.id === accountId
}

/** Unlike after a sign-out, there is somebody else to read what is told to the person. */
export function isAnotherSignedIn(client: QueryClient, accountId: string): boolean {
  const current = signedInAccount(client)
  return current !== null && current.id !== accountId
}

export function signedInAccount(client: QueryClient): Account | null {
  const access = client.getQueryData(accessQuery.queryKey)
  return access?.status === "signed_in" ? access.account : null
}

/** What the list of this account says, while it is the one signed in. */
export function groupsOf(client: QueryClient, accountId: string): GroupSummary[] {
  const access = client.getQueryData(accessQuery.queryKey)
  return access?.status === "signed_in" && access.account.id === accountId ? access.groups : []
}

/** With no network, who the device knows that is signed in. It counts as old, so the API is asked at once. */
export function restoreAccess(client: QueryClient, accountId: string, group: GroupSummary): void {
  const account = { id: accountId, name: "", email: "", image: null }
  client.setQueryData(accessQuery.queryKey, { status: "signed_in", account, groups: [group] }, { updatedAt: RESTORED_AT })
  dataOwners.set(client, accountId)
}

/** Of the account of the screen, for the writes that it asks for. */
export function useAccountId(): string {
  const { access } = useAccess()
  return access.status === "signed_in" ? access.account.id : ""
}

/** Reads the access again when the session is of another account. One that is over, or cannot be read, is not a change. */
export async function checkAccountChange(client: QueryClient): Promise<void> {
  const account = signedInAccount(client)
  if (account) await confirmAccount(client, account.id, null).catch(() => {})
}

async function readSessionAccountId(): Promise<string | null> {
  const { data, error } = await reach(() => authClient.getSession())
  if (error && error.status !== 401) throw new ApiError(error.status, error.code, error.message)
  return data ? data.user.id : null
}

async function fetchAccess(): Promise<SettledAccess> {
  try {
    // Better Auth renews the session cookie on this call, which a plain API route would not do.
    const session = await reach(() => authClient.getSession())
    if (session.error) throw new ApiError(session.error.status, session.error.code, session.error.message)
    if (!session.data) return { status: "signed_out" }

    const { id, name, email, image = null } = session.data.user
    const { groups } = await apiGet("/groups", groupListSchema)
    return { status: "signed_in", account: { id, name, email, image }, groups }
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return { status: "signed_out" }
    throw error
  }
}
