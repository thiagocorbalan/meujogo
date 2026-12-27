import {
  groupListSchema,
  groupSummarySchema,
  meSchema,
  updateMeRequestSchema,
  type CreateGroupRequest,
  type GroupSummary,
  type Me,
} from "@meujogo/shared"
import { queryOptions, type QueryClient } from "@tanstack/react-query"
import { ApiError, apiGet, apiWrite, fieldErrorsOf, mayHaveBeenWritten } from "../../lib/api-client"
import { apiQueryDefaults } from "../../lib/query-client"
import { accessQuery, confirmAccount } from "../access/access-query"
import { clearLastGroup, readLastGroup, saveLastGroup } from "../access/last-group"

/** Read once each time the flow opens: only then it decides whether to ask for the name. */
export const meQuery = queryOptions({
  queryKey: ["me"],
  queryFn: () => apiGet("/me", meSchema),
  ...apiQueryDefaults,
  staleTime: Infinity,
  gcTime: 0,
})

export type Creation = {
  /** `null` when the account already has a name. */
  accountName: string | null
  request: CreateGroupRequest & { requestId: string }
}

export type CreatedGroup = {
  group: GroupSummary
  /** It came from an earlier try, whose answer was lost, and not from the answers of this one. */
  hasEarlierAnswers: boolean
}

const UNANSWERED_KEY = ["unanswered-group"]

/** What was sent and may have become a group. It outlives the flow, so that opening it again repeats the request. */
export function readUnanswered(queryClient: QueryClient): Creation | null {
  return queryClient.getQueryData<Creation>(UNANSWERED_KEY) ?? null
}

function keepUnanswered(queryClient: QueryClient, creation: Creation | null): void {
  if (creation === null) {
    queryClient.removeQueries({ queryKey: UNANSWERED_KEY })
    return
  }
  queryClient.setQueryDefaults(UNANSWERED_KEY, { gcTime: Infinity })
  queryClient.setQueryData(UNANSWERED_KEY, creation)
}

/** Creates the group, or finds the one a request without an answer created. */
export async function createGroup(queryClient: QueryClient, email: string, creation: Creation): Promise<CreatedGroup> {
  const { accountName, request } = creation
  await confirmAccount(queryClient, email)

  const unanswered = readUnanswered(queryClient)
  const earlier = unanswered?.request.requestId === request.requestId ? unanswered : null
  const isChanged = earlier !== null && JSON.stringify(earlier) !== JSON.stringify(creation)
  const found = earlier && (await findGroup(request.requestId))
  if (found) return finish(queryClient, { group: found, hasEarlierAnswers: isChanged })

  if (accountName !== null) await renameAccount(accountName)
  keepUnanswered(queryClient, creation)
  const takeBackLastGroup = expectLastGroup(request.requestId)
  const group = await sendGroup(request).catch((error: Error) => {
    if (!mayHaveBeenWritten(error)) {
      keepUnanswered(queryClient, earlier)
      takeBackLastGroup()
    }
    throw error
  })
  // The earlier request can still arrive after the search, and the API answers with the group it made.
  return finish(queryClient, { group, hasEarlierAnswers: isChanged && group.name !== request.name })
}

/**
 * The request gives the group its id. Saved before the answer, it takes the person to the group even when the
 * page is loaded again without one.
 */
function expectLastGroup(requestId: string): () => void {
  const previous = readLastGroup()
  saveLastGroup(requestId)
  return () => {
    // Another tab can have opened a group since then.
    if (readLastGroup() !== requestId) return
    if (previous === null) clearLastGroup()
    else saveLastGroup(previous)
  }
}

async function sendGroup(request: Creation["request"]): Promise<GroupSummary> {
  try {
    return await apiWrite("POST", "/groups", groupSummarySchema, request)
  } catch (error) {
    const isLost = error instanceof Error && mayHaveBeenWritten(error)
    const group = isLost ? await findGroup(request.requestId).catch(() => null) : null
    if (!group) throw error
    return group
  }
}

/** Not through the access, which would take the flow away with a session that is over. */
async function findGroup(requestId: string): Promise<GroupSummary | null> {
  const { groups } = await apiGet("/groups", groupListSchema)
  return groups.find(({ id }) => id === requestId) ?? null
}

async function finish(queryClient: QueryClient, created: CreatedGroup): Promise<CreatedGroup> {
  keepUnanswered(queryClient, null)
  await addToAccess(queryClient, created.group)
  saveLastGroup(created.group.id)
  return created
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
