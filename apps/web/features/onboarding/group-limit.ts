import { groupLimitSchema } from "@meujogo/shared"
import { queryOptions, type QueryClient } from "@tanstack/react-query"
import { apiGet, apiPost } from "../../lib/api-client"
import { apiQueryDefaults } from "../../lib/query-client"
import { accessQuery, confirmAccount } from "../access/access-query"

/** Read once each time the flow opens, so that no other reading takes it away once it started. */
export const groupLimitQuery = queryOptions({
  queryKey: ["group-limit"],
  queryFn: async ({ client }) => {
    const limit = await apiGet("/me/group-limit", groupLimitSchema)
    if (!limit.canCreate) await rereadGroups(client)
    return limit
  },
  ...apiQueryDefaults,
  staleTime: Infinity,
  gcTime: 0,
})

/**
 * The group that reached the limit can be missing from the list: it came from another tab, or from a request
 * whose answer was lost. Without it there is no group to go back to.
 */
async function rereadGroups(client: QueryClient): Promise<void> {
  const { queryKey } = accessQuery
  try {
    await client.refetchQueries({ queryKey }, { throwOnError: true })
  } catch (error) {
    const access = client.getQueryData(queryKey)
    const hasOwnGroup = access?.status === "signed_in" && access.groups.some(({ role }) => role === "owner")
    if (!hasOwnGroup) throw error
  }
}

export async function joinProWaitlist(client: QueryClient, accountId: string): Promise<void> {
  await confirmAccount(client, accountId, "O pedido de aviso não foi enviado.")
  await apiPost("/pro-waitlist")
}
