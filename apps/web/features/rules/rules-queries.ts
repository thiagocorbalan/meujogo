import {
  groupRulesSchema,
  type GroupRules,
  type MarkGroupRulesSeenRequest,
  type SaveGroupRulesRequest,
} from "@meujogo/shared"
import { queryOptions, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { ApiError, apiGet, apiPost, apiWrite, mayHaveBeenWritten } from "../../lib/api-client"
import { ACCESS_QUERY_KEY, apiQueryDefaults } from "../../lib/query-client"
import { confirmAccount, isStillSignedIn, signedInAccount } from "../access/access-query"
import { groupQuery, isNotFound } from "../group-shell/group-queries"

const rulesKey = (slug: string) => ["groups", slug, "rules"] as const
const apiPath = (slug: string) => `/groups/${slug}/rules`

export function rulesQuery(slug: string) {
  return queryOptions({
    queryKey: rulesKey(slug),
    queryFn: async ({ client }): Promise<GroupRules> => {
      try {
        return await readRules(slug)
      } catch (error) {
        // The notice of the Grupo tab also reads this, so the group itself says whether it is gone.
        if (isNotFound(error)) void client.invalidateQueries({ queryKey: groupQuery(slug).queryKey, exact: true })
        throw error
      }
    },
    ...apiQueryDefaults,
  })
}

export const UNSAVED_RULES_TEXT = "O que você escreveu não foi salvo."

/** Saves only as the account that wrote the text. */
export function useSaveRules(slug: string, accountId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: rulesKey(slug),
    mutationFn: async (request: SaveGroupRulesRequest) => {
      await confirmAccount(queryClient, accountId, UNSAVED_RULES_TEXT)
      const saved = await writeRules(slug, request)
      if (!isStillSignedIn(queryClient, accountId)) return
      // A read from before the save could still arrive and bring the old text back.
      await queryClient.cancelQueries({ queryKey: rulesKey(slug) })
      queryClient.setQueryData(rulesKey(slug), saved)
    },
    networkMode: "always",
    onError: (error) => {
      const hasLostRole = error instanceof ApiError && error.status === 403
      if (hasLostRole) void queryClient.invalidateQueries({ queryKey: ACCESS_QUERY_KEY })
    },
  })
}

/** Read at the moment of a tap, because a second one can come before the screen is drawn again. */
export function isSavingRules(queryClient: QueryClient, slug: string): boolean {
  return queryClient.isMutating({ mutationKey: rulesKey(slug) }) > 0
}

/** Without an answer, the version on the screen stays new, and the next visit tries again. */
export async function markRulesSeen(queryClient: QueryClient, slug: string, version: number): Promise<void> {
  const queryKey = rulesKey(slug)
  const reader = signedInAccount(queryClient)?.id
  if (reader === undefined) return
  try {
    await confirmAccount(queryClient, reader, null)
    await apiPost(`${apiPath(slug)}/seen`, { version } satisfies MarkGroupRulesSeenRequest)
  } catch {
    return
  }
  if (!isStillSignedIn(queryClient, reader)) return
  // A read from before this one would bring the notice back.
  const wasReading = queryClient.isFetching({ queryKey }) > 0
  await queryClient.cancelQueries({ queryKey })
  queryClient.setQueryData<GroupRules>(queryKey, (current) =>
    current?.rules && current.rules.version <= version ? { ...current, hasUnseenVersion: false } : current
  )
  if (wasReading) void queryClient.invalidateQueries({ queryKey })
}

function readRules(slug: string): Promise<GroupRules> {
  return apiGet(apiPath(slug), groupRulesSchema)
}

async function writeRules(slug: string, request: SaveGroupRulesRequest): Promise<GroupRules> {
  try {
    return await apiWrite("PUT", apiPath(slug), groupRulesSchema, request)
  } catch (error) {
    if (!(error instanceof Error) || !mayHaveBeenWritten(error)) throw error
    // Saving again would make another version, and warn everybody twice.
    const current = await readRules(slug).catch(() => null)
    if (current && (current.rules?.contentMd ?? "") === request.contentMd) return current
    throw error
  }
}
