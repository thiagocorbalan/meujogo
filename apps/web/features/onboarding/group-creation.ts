import {
  groupSummarySchema,
  meSchema,
  updateMeRequestSchema,
  type CreateGroupRequest,
  type GroupSummary,
  type Me,
} from "@meujogo/shared"
import { queryOptions, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { ApiError, apiGet, apiWrite, fieldErrorsOf } from "../../lib/api-client"
import { apiQueryDefaults } from "../../lib/query-client"
import { accessQuery, confirmAccount } from "../access/access-query"
import { saveLastGroup } from "../access/last-group"

/** Read once each time the flow opens: only then it decides whether to ask for the name. */
export const meQuery = queryOptions({
  queryKey: ["me"],
  queryFn: () => apiGet("/me", meSchema),
  ...apiQueryDefaults,
  staleTime: Infinity,
  gcTime: 0,
})

type Creation = {
  /** `null` when the account already has a name. */
  accountName: string | null
  request: CreateGroupRequest
}

/** The same `requestId` can be sent again: the API answers with the group it already created. */
export function useGroupCreation(email: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ accountName, request }: Creation): Promise<GroupSummary> => {
      await confirmAccount(queryClient, email)
      if (accountName !== null) await renameAccount(accountName)
      const group = await apiWrite("POST", "/groups", groupSummarySchema, request)
      await addToAccess(queryClient, group)
      saveLastGroup(group.slug)
      return group
    },
    networkMode: "always",
  })
}

async function renameAccount(accountName: string): Promise<Me> {
  try {
    return await apiWrite("PATCH", "/me", meSchema, updateMeRequestSchema.parse({ name: accountName }))
  } catch (error) {
    const { name } = fieldErrorsOf(error)
    if (!(error instanceof ApiError) || name === undefined) throw error
    // The group also has a `name`.
    throw new ApiError(error.status, error.code, error.message, { fields: { accountName: [name] } })
  }
}

/** At once, because a group outside the list shows as unavailable; and then read again. */
async function addToAccess(queryClient: QueryClient, group: GroupSummary): Promise<void> {
  const { queryKey } = accessQuery
  // A list from before the group could still arrive and take it away.
  await queryClient.cancelQueries({ queryKey })
  queryClient.setQueryData(queryKey, (access) =>
    access?.status === "signed_in"
      ? { ...access, groups: [...access.groups.filter(({ id }) => id !== group.id), group] }
      : access
  )
  void queryClient.invalidateQueries({ queryKey })
}
