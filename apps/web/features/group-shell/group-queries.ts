import { groupDetailSchema, type GroupDetail } from "@meujogo/shared"
import { queryOptions, type QueryClient } from "@tanstack/react-query"
import { ApiError, apiGet } from "../../lib/api-client"
import { ACCESS_QUERY_KEY, apiQueryDefaults } from "../../lib/query-client"
import { accessQuery } from "../access/access-query"

/**
 * `null` when the API does not serve the group to this person. As data, and not as an error, it
 * outlives a new try that is still running or that fails. Asked by an old address, the API answers with the
 * group and its current slug.
 */
export function groupQuery(slug: string) {
  return queryOptions({
    queryKey: ["groups", slug],
    queryFn: async ({ client }) => {
      try {
        const group = await apiGet(`/groups/${slug}`, groupDetailSchema)
        followGroup(client, slug, group)
        return group
      } catch (error) {
        if (!isNotFound(error)) throw error
        reloadGroupList(client)
        return null
      }
    },
    ...apiQueryDefaults,
  })
}

function followGroup(client: QueryClient, slug: string, group: GroupDetail): void {
  // What is cached for the new address can be from when the group was here, and would send the person back.
  if (group.slug !== slug) client.setQueryData(groupQuery(group.slug).queryKey, group)
  const access = client.getQueryData(accessQuery.queryKey)
  const isListOld = access?.status === "signed_in" && !access.groups.some((listed) => listed.slug === group.slug)
  if (isListOld) reloadGroupList(client)
}

/** Here because the courts, which the settings read, also make them old. */
export const settingsKey = (slug: string) => ["groups", slug, "settings"] as const

export async function markGroupUnavailable(client: QueryClient, slug: string): Promise<void> {
  const { queryKey } = groupQuery(slug)
  // An answer from before the group was gone could still arrive and bring it back.
  await client.cancelQueries({ queryKey, exact: true })
  client.setQueryData(queryKey, null)
  reloadGroupList(client)
}

/** The cached list still offers the group that is gone, or by the address it had. */
function reloadGroupList(client: QueryClient): void {
  void client.invalidateQueries({ queryKey: ACCESS_QUERY_KEY })
}

export function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404
}
