import {
  groupDetailSchema,
  groupEmblemSchema,
  groupSummarySchema,
  type GroupSummary,
  type UpdateGroupIdentityRequest,
} from "@meujogo/shared"
import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { AccountChangedError } from "../../lib/account-errors"
import { apiDelete, ApiError, apiGet, apiUpload, apiWrite, isSessionOver, mayHaveBeenWritten } from "../../lib/api-client"
import { ACCESS_QUERY_KEY } from "../../lib/query-client"
import { confirmAccount, isStillSignedIn, storeGroup } from "../access/access-query"
import { groupQuery } from "../group-shell/group-queries"
import { forgetInvitedGroups } from "../invite/invite-queries"

const identityKey = (id: string) => ["identity", id] as const

/** What was done to the emblem: another image, `null` to take it away, or nothing. */
export type EmblemChange = File | null | undefined

const UNSAVED_EMBLEM_TEXT = "O emblema não foi salvo."

type Saving = { changes: UpdateGroupIdentityRequest | null; emblem: EmblemChange }

/** The emblem goes after the rest, so it can fail with the rest saved. */
export class EmblemNotSavedError extends Error {
  readonly wasRemoval: boolean
  readonly wereDetailsSaved: boolean

  constructor(cause: unknown, { wasRemoval, wereDetailsSaved }: { wasRemoval: boolean; wereDetailsSaved: boolean }) {
    super("The emblem was not saved", { cause })
    this.name = "EmblemNotSavedError"
    this.wasRemoval = wasRemoval
    this.wereDetailsSaved = wereDetailsSaved
  }
}

type SaveIdentityOptions = {
  group: Pick<GroupSummary, "id" | "slug">
  /** The account that filled in the form. */
  accountId: string
  onDetailsSaved: () => void
}

export function useSaveIdentity({ group: { id, slug }, accountId, onDetailsSaved }: SaveIdentityOptions) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: identityKey(id),
    mutationFn: async ({ changes, emblem }: Saving): Promise<void> => {
      await confirmAccount(queryClient, accountId, changes ? "A identidade não foi salva." : UNSAVED_EMBLEM_TEXT)
      if (changes) {
        const saved = await writeIdentity(slug, changes)
        if (isStillSignedIn(queryClient, accountId)) await storeIdentity(queryClient, slug, saved)
        onDetailsSaved()
      }
      if (emblem === undefined) return
      try {
        if (changes) await confirmAccount(queryClient, accountId, UNSAVED_EMBLEM_TEXT)
        const emblemUrl = emblem ? await uploadEmblem(slug, emblem) : await removeEmblem(slug)
        if (isStillSignedIn(queryClient, accountId)) await storeEmblem(queryClient, { id, slug }, emblemUrl)
      } catch (error) {
        if (error instanceof AccountChangedError) throw error
        throw new EmblemNotSavedError(error, { wasRemoval: emblem === null, wereDetailsSaved: changes !== null })
      }
    },
    networkMode: "always",
    onSettled: () => forgetInvitedGroups(queryClient),
    onError: (error) => {
      const reason = error instanceof EmblemNotSavedError ? error.cause : error
      const hasLostRole = reason instanceof ApiError && reason.status === 403
      // A write without an answer can have changed the emblem, and taken the one on the screen away.
      const isEmblemOld = error instanceof EmblemNotSavedError && !isSessionOver(reason) && isUnanswered(reason)
      if (hasLostRole || isEmblemOld) void queryClient.invalidateQueries({ queryKey: ACCESS_QUERY_KEY })
    },
  })
}

/** Read at the moment of a tap, because a second one can come before the screen is drawn again. */
export function isSavingIdentity(queryClient: QueryClient, id: string): boolean {
  return queryClient.isMutating({ mutationKey: identityKey(id) }) > 0
}

async function writeIdentity(slug: string, changes: UpdateGroupIdentityRequest): Promise<GroupSummary> {
  try {
    return await apiWrite("PATCH", `/groups/${slug}/identity`, groupSummarySchema, changes)
  } catch (error) {
    if (!isUnanswered(error)) throw error
    // The group answers at the address it had, so this finds it even when the change was the address.
    const current = await apiGet(`/groups/${slug}`, groupDetailSchema).catch(() => null)
    const wasWritten = Object.entries(changes).every(([field, value]) => current?.[field as keyof typeof changes] === value)
    if (current && wasWritten) return groupSummarySchema.parse(current)
    throw error
  }
}

async function uploadEmblem(slug: string, file: File): Promise<string> {
  return (await apiUpload(`/groups/${slug}/emblem`, file, groupEmblemSchema)).emblemUrl
}

async function removeEmblem(slug: string): Promise<null> {
  try {
    await apiDelete(`/groups/${slug}/emblem`)
  } catch (error) {
    if (!isUnanswered(error)) throw error
    const current = await apiGet(`/groups/${slug}`, groupDetailSchema).catch(() => null)
    if (current?.emblemUrl !== null) throw error
  }
  return null
}

async function storeEmblem(
  queryClient: QueryClient,
  { id, slug }: Pick<GroupSummary, "id" | "slug">,
  emblemUrl: string | null
): Promise<void> {
  // The group is cached by address, and it can have had more than one.
  const queries = queryClient.getQueryCache().findAll({
    predicate: ({ queryKey: [scope, address, ...rest], state }) =>
      scope === "groups" &&
      rest.length === 0 &&
      (address === slug || (state.data as GroupSummary | null | undefined)?.id === id),
  })
  for (const query of queries) {
    const { queryKey } = query
    const wasReading = query.state.fetchStatus !== "idle"
    // A read from before the change could still arrive and bring the old emblem back.
    await queryClient.cancelQueries({ queryKey, exact: true })
    const { data, dataUpdatedAt: updatedAt } = query.state
    // Only the emblem is new: the rest is as old as it was.
    if (data) queryClient.setQueryData(queryKey, { ...(data as GroupSummary), emblemUrl }, { updatedAt })
    if (wasReading) void queryClient.invalidateQueries({ queryKey, exact: true })
  }
  await storeGroup(queryClient, id, { emblemUrl })
}

function isUnanswered(error: unknown): boolean {
  return error instanceof Error && mayHaveBeenWritten(error)
}

/** Puts the saved group in the list and in its queries, which go along when it changes address. */
async function storeIdentity(queryClient: QueryClient, slug: string, saved: GroupSummary): Promise<void> {
  const { queryKey } = groupQuery(slug)
  // A read from before the change could still arrive and bring the old address back.
  await queryClient.cancelQueries({ queryKey, exact: true })
  queryClient.setQueryData(queryKey, (detail) => detail && { ...detail, ...saved })
  if (saved.slug !== slug) {
    for (const query of queryClient.getQueryCache().findAll({ queryKey })) {
      const { data, dataUpdatedAt: updatedAt } = query.state
      const [scope, , ...rest] = query.queryKey
      if (data !== undefined) queryClient.setQueryData([scope, saved.slug, ...rest], data, { updatedAt })
    }
  }
  await storeGroup(queryClient, saved.id, saved)
}
