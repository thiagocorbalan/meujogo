import { groupDetailSchema, playerListSchema } from "@meujogo/shared"
import { queryOptions, type QueryClient } from "@tanstack/react-query"
import { ApiError, apiGet } from "../../lib/api-client"
import { ACCESS_QUERY_KEY, apiQueryDefaults } from "../../lib/query-client"

/**
 * `null` when the API does not serve the group to this person. As data, and not as an error, it
 * outlives a new try that is still running or that fails.
 */
export function groupQuery(slug: string) {
  return queryOptions({
    queryKey: ["groups", slug],
    queryFn: async ({ client }) => {
      try {
        return await apiGet(`/groups/${slug}`, groupDetailSchema)
      } catch (error) {
        if (!isNotFound(error)) throw error
        reloadGroupList(client)
        return null
      }
    },
    ...apiQueryDefaults,
  })
}

/** The schema drops the playing attributes that the API adds for an admin. */
export function activePlayersQuery(slug: string) {
  return queryOptions({
    queryKey: ["groups", slug, "players", { status: "active" }],
    queryFn: async ({ client }) => {
      try {
        return (await apiGet(`/groups/${slug}/players?status=active`, playerListSchema)).players
      } catch (error) {
        if (isNotFound(error)) {
          client.setQueryData(groupQuery(slug).queryKey, null)
          reloadGroupList(client)
        }
        throw error
      }
    },
    ...apiQueryDefaults,
  })
}

/** The cached list still offers the group that is gone. */
function reloadGroupList(client: QueryClient): void {
  void client.invalidateQueries({ queryKey: ACCESS_QUERY_KEY })
}

function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404
}
