import { groupSettingsSchema, type GroupSettings, type UpdateGroupSettingsRequest } from "@meujogo/shared"
import { queryOptions, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { ApiError, apiGet, apiWrite, mayHaveBeenWritten } from "../../lib/api-client"
import { ACCESS_QUERY_KEY, apiQueryDefaults } from "../../lib/query-client"
import { AccountNotConfirmedError } from "../../lib/account-errors"
import { confirmAccount, isStillSignedIn } from "../access/access-query"
import { courtsKey } from "../courts/court-queries"
import { isNotFound, markGroupUnavailable, settingsKey } from "../group-shell/group-queries"
import { playersKey } from "../players/player-queries"

const settingsPath = (slug: string) => `/groups/${slug}/settings`

export function settingsQuery(slug: string) {
  return queryOptions({
    queryKey: settingsKey(slug),
    queryFn: async ({ client }): Promise<GroupSettings> => {
      try {
        return await readSettings(slug)
      } catch (error) {
        if (isNotFound(error)) await markGroupUnavailable(client, slug)
        throw error
      }
    },
    ...apiQueryDefaults,
  })
}

export function useSaveSettings(slug: string, accountId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: settingsKey(slug),
    mutationFn: async (request: UpdateGroupSettingsRequest) => {
      await confirmAccount(queryClient, accountId, "A configuração não foi salva.")
      await storeSettings(queryClient, slug, await writeSettings(slug, request), accountId)
    },
    networkMode: "always",
    onSettled: (_output, error) => refreshAfterSave(queryClient, slug, error),
  })
}

/** Changes only this setting, from outside the form. */
export function useRequireApproval(slug: string, accountId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: settingsKey(slug),
    mutationFn: async (requiresApproval: boolean) => {
      await confirmAccount(queryClient, accountId, "A aprovação de quem entra não mudou.")
      await storeSettings(queryClient, slug, await writeApproval(slug, requiresApproval), accountId)
    },
    networkMode: "always",
    onSettled: (_output, error) => refreshAfterSave(queryClient, slug, error),
  })
}

async function writeApproval(slug: string, requiresApproval: boolean): Promise<GroupSettings> {
  try {
    return await writeSettings(slug, { requiresApproval })
  } catch (error) {
    if (!(error instanceof Error) || !mayHaveBeenWritten(error)) throw error
    const current = await readSettings(slug).catch(() => null)
    if (current?.requiresApproval !== requiresApproval) throw error
    return current
  }
}

function readSettings(slug: string): Promise<GroupSettings> {
  return apiGet(settingsPath(slug), groupSettingsSchema)
}

function writeSettings(slug: string, request: UpdateGroupSettingsRequest): Promise<GroupSettings> {
  return apiWrite("PUT", settingsPath(slug), groupSettingsSchema, request)
}

async function storeSettings(queryClient: QueryClient, slug: string, saved: GroupSettings, sender: string): Promise<void> {
  // Canceling would stop what the next account is reading.
  if (!isStillSignedIn(queryClient, sender)) return
  const { queryKey } = settingsQuery(slug)
  // A read from before the save could still arrive and bring the old values back.
  await queryClient.cancelQueries({ queryKey })
  queryClient.setQueryData(queryKey, saved)
}

/** Read at the moment of a tap, because a second one can come before the screen is drawn again. */
export function isSavingSettings(queryClient: QueryClient, slug: string): boolean {
  return queryClient.isMutating({ mutationKey: settingsKey(slug) }) > 0
}

function refreshAfterSave(queryClient: QueryClient, slug: string, error: Error | null): void {
  // Nothing was sent.
  if (error instanceof AccountNotConfirmedError) return
  const status = error instanceof ApiError ? error.status : null
  // Reading again would be refused too, and that takes the screen away with what was typed on it.
  const isScreenAtRisk = status === 401 || status === 404
  const refetchType = isScreenAtRisk ? "none" : "active"
  if (error && !isScreenAtRisk) void queryClient.invalidateQueries({ queryKey: settingsKey(slug) })
  // The settings say which court is the default one, and whether goalkeepers are rated.
  void queryClient.invalidateQueries({ queryKey: courtsKey(slug), refetchType })
  void queryClient.invalidateQueries({ queryKey: playersKey(slug), refetchType })
  if (status === 403) void queryClient.invalidateQueries({ queryKey: ACCESS_QUERY_KEY })
}
