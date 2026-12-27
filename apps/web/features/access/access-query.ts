import { groupListSchema } from "@meujogo/shared"
import { queryOptions, useQuery, type QueryClient } from "@tanstack/react-query"
import { ApiError, apiGet, reach } from "../../lib/api-client"
import { authClient } from "../../lib/auth-client"
import { ACCESS_QUERY_KEY, apiQueryDefaults } from "../../lib/query-client"
import type { Access, SettledAccess } from "./resolve-redirect"

export const accessQuery = queryOptions({
  queryKey: ACCESS_QUERY_KEY,
  queryFn: async ({ client }) => {
    const access = await fetchAccess()
    if (access.status === "signed_in") dropDataOfOthers(client, access.account.email)
    return access
  },
  ...apiQueryDefaults,
})

export function useAccess() {
  const query = useQuery(accessQuery)
  const access: Access = query.data ?? { status: query.isError ? "error" : "loading" }
  return { access, hasFailed: query.errorUpdateCount > 0, reload: () => void query.refetch() }
}

/** Who the data in the cache belongs to. It outlives a sign-out, after which somebody else can sign in. */
const dataOwners = new WeakMap<QueryClient, string>()

function dropDataOfOthers(client: QueryClient, email: string): void {
  const owner = dataOwners.get(client)
  if (owner !== undefined && owner !== email) {
    client.removeQueries({ predicate: ({ queryKey }) => queryKey[0] !== ACCESS_QUERY_KEY[0] })
  }
  dataOwners.set(client, email)
}

/**
 * Whether the session is now of another account than the one on the screen, as when somebody signs in
 * on another tab. If so, the access is read again. A session that is over, or cannot be read, is not a change.
 */
export async function checkAccountChange(client: QueryClient): Promise<boolean> {
  const access = client.getQueryData(accessQuery.queryKey)
  if (access?.status !== "signed_in") return false
  const session = await authClient.getSession().catch(() => null)
  const email = session?.data?.user.email
  if (!email || email === access.account.email) return false
  await client.invalidateQueries({ queryKey: accessQuery.queryKey })
  return true
}

async function fetchAccess(): Promise<SettledAccess> {
  try {
    // Better Auth renews the session cookie on this call, which a plain API route would not do.
    const session = await reach(() => authClient.getSession())
    if (session.error) throw new ApiError(session.error.status, session.error.code, session.error.message)
    if (!session.data) return { status: "signed_out" }

    const { name, email, image = null } = session.data.user
    const { groups } = await apiGet("/groups", groupListSchema)
    return { status: "signed_in", account: { name, email, image }, groups }
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return { status: "signed_out" }
    throw error
  }
}
