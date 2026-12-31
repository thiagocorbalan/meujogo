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
import { MAYBE_SAVED } from "../../lib/account-errors"
import { ApiError, apiGet, apiWrite, fieldErrorsOf, mayHaveBeenWritten } from "../../lib/api-client"
import { apiQueryDefaults } from "../../lib/query-client"
import { accessQuery, confirmAccount, isStillSignedIn } from "../access/access-query"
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

const NOT_CREATED_TEXT = "O grupo não foi criado."

type Unanswered = {
  creation: Creation
  /** The last group used before the first try, to go back to if the API refuses the request in the end. */
  previousGroup: string | null
}

const UNANSWERED_KEY = ["unanswered-group"]

/** What was sent and may have become a group. It outlives the flow, so that opening it again repeats the request. */
export function readUnanswered(queryClient: QueryClient): Unanswered | null {
  return queryClient.getQueryData<Unanswered>(UNANSWERED_KEY) ?? null
}

function keepUnanswered(queryClient: QueryClient, unanswered: Unanswered | null): void {
  if (unanswered === null) {
    queryClient.removeQueries({ queryKey: UNANSWERED_KEY })
    return
  }
  queryClient.setQueryDefaults(UNANSWERED_KEY, { gcTime: Infinity })
  queryClient.setQueryData(UNANSWERED_KEY, unanswered)
}

/** Creates the group, or finds the one a request without an answer created. */
export async function createGroup(queryClient: QueryClient, accountId: string, creation: Creation): Promise<CreatedGroup> {
  const { accountName, request } = creation
  const unanswered = readUnanswered(queryClient)
  const earlier = unanswered?.creation.request.requestId === request.requestId ? unanswered : null
  // Not even when the search finds nothing, because the earlier request can still arrive.
  const confirm = () => confirmAccount(queryClient, accountId, earlier ? MAYBE_SAVED : NOT_CREATED_TEXT)
  await confirm()

  const isChanged = earlier !== null && JSON.stringify(earlier.creation) !== JSON.stringify(creation)
  const found = earlier && (await findGroup(request.requestId))
  if (found) return finish(queryClient, accountId, { group: found, hasEarlierAnswers: isChanged })

  // Again before each write, because what comes before it takes long enough for somebody else to sign in.
  if (earlier) await confirm()
  if (accountName !== null) {
    await renameAccount(accountName)
    await confirm()
  }
  const lastGroup = readLastGroup()
  // After an earlier try, the last group is the one of the request itself.
  const previousGroup = earlier && lastGroup === request.requestId ? earlier.previousGroup : lastGroup
  keepUnanswered(queryClient, { creation, previousGroup })
  // The request gives the group its id. Saved before the answer, it takes the person to the group even when
  // the page is loaded again without one.
  saveLastGroup(request.requestId)
  const group = await sendGroup(request).catch((error: Error) => {
    if (!mayHaveBeenWritten(error)) {
      if (isStillSignedIn(queryClient, accountId)) keepUnanswered(queryClient, earlier)
      restoreLastGroup(request.requestId, previousGroup)
    }
    throw error
  })
  // The earlier request can still arrive after the search, and the API answers with the group it made.
  return finish(queryClient, accountId, { group, hasEarlierAnswers: isChanged && group.name !== request.name })
}

function restoreLastGroup(requestId: string, previousGroup: string | null): void {
  // Another tab can have opened a group since then.
  if (readLastGroup() !== requestId) return
  if (previousGroup === null) clearLastGroup()
  else saveLastGroup(previousGroup)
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

async function finish(queryClient: QueryClient, accountId: string, created: CreatedGroup): Promise<CreatedGroup> {
  if (!isStillSignedIn(queryClient, accountId)) return created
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
