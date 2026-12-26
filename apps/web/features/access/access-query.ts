import { groupListSchema } from "@meujogo/shared"
import { queryOptions, useQuery } from "@tanstack/react-query"
import { ApiError, apiGet, reach } from "../../lib/api-client"
import { authClient } from "../../lib/auth-client"
import { ACCESS_QUERY_KEY, apiQueryDefaults } from "../../lib/query-client"
import type { Access, SettledAccess } from "./resolve-redirect"

export const accessQuery = queryOptions({
  queryKey: ACCESS_QUERY_KEY,
  queryFn: fetchAccess,
  ...apiQueryDefaults,
})

export function useAccess() {
  const query = useQuery(accessQuery)
  const access: Access = query.data ?? { status: query.isError ? "error" : "loading" }
  return { access, hasFailed: query.errorUpdateCount > 0, reload: () => void query.refetch() }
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
