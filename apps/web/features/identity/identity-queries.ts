import {
  groupDetailSchema,
  groupEmblemSchema,
  groupSummarySchema,
  type GroupSummary,
  type UpdateGroupIdentityRequest,
} from "@meujogo/shared"
import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { ApiError, apiGet, apiUpload, apiWrite, isSessionOver, mayHaveBeenWritten } from "../../lib/api-client"
import { ACCESS_QUERY_KEY } from "../../lib/query-client"
import { confirmAccount, storeGroup } from "../access/access-query"
import { groupQuery } from "../group-shell/group-queries"

const identityKey = (id: string) => ["identity", id] as const

type Saving = { changes: UpdateGroupIdentityRequest | null; emblem: File | null }

/** The emblem goes after the rest, so it can fail with the rest saved. */
export class EmblemNotSavedError extends Error {
  readonly wereDetailsSaved: boolean

  constructor(cause: unknown, wereDetailsSaved: boolean) {
    super("The emblem was not saved", { cause })
    this.name = "EmblemNotSavedError"
    this.wereDetailsSaved = wereDetailsSaved
  }
}

type SaveIdentityOptions = {
  group: Pick<GroupSummary, "id" | "slug">
  /** The account that filled in the form. */
  email: string
  onDetailsSaved: () => void
}

export function useSaveIdentity({ group: { id, slug }, email, onDetailsSaved }: SaveIdentityOptions) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: identityKey(id),
    mutationFn: async ({ changes, emblem }: Saving): Promise<void> => {
      await confirmAccount(queryClient, email)
      if (changes) {
        await storeIdentity(queryClient, slug, await writeIdentity(slug, changes))
        onDetailsSaved()
      }
      if (!emblem) return
      try {
        const { emblemUrl } = await apiUpload(`/groups/${slug}/emblem`, emblem, groupEmblemSchema)
        await storeGroup(queryClient, id, { emblemUrl })
      } catch (error) {
        throw new EmblemNotSavedError(error, changes !== null)
      }
    },
    networkMode: "always",
    onError: (error) => {
      const reason = error instanceof EmblemNotSavedError ? error.cause : error
      const hasLostRole = reason instanceof ApiError && reason.status === 403
      // An upload without an answer can have changed the emblem, and taken the one on the screen away.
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
