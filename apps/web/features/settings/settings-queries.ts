import { groupSettingsSchema, type GroupSettings, type UpdateGroupSettingsRequest } from "@meujogo/shared"
import { queryOptions, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { ApiError, apiGet, apiWrite } from "../../lib/api-client"
import { ACCESS_QUERY_KEY, apiQueryDefaults } from "../../lib/query-client"
import { groupQuery, isNotFound, markGroupUnavailable, settingsKey } from "../group-shell/group-queries"

const settingsPath = (slug: string) => `/groups/${slug}/settings`

export function settingsQuery(slug: string) {
  return queryOptions({
    queryKey: settingsKey(slug),
    queryFn: async ({ client }): Promise<GroupSettings> => {
      try {
        return await apiGet(settingsPath(slug), groupSettingsSchema)
      } catch (error) {
        if (isNotFound(error)) await markGroupUnavailable(client, slug)
        throw error
      }
    },
    ...apiQueryDefaults,
  })
}

export function useSaveSettings(slug: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: settingsKey(slug),
    mutationFn: async (request: UpdateGroupSettingsRequest) => {
      const saved = await apiWrite("PUT", settingsPath(slug), groupSettingsSchema, request)
      const { queryKey } = settingsQuery(slug)
      // A read from before the save could still arrive and bring the old values back.
      await queryClient.cancelQueries({ queryKey })
      queryClient.setQueryData(queryKey, saved)
    },
    networkMode: "always",
    onSettled: (_output, error) => refreshAfterSave(queryClient, slug, error),
  })
}

/** Read at the moment of a tap, because a second one can come before the screen is drawn again. */
export function isSavingSettings(queryClient: QueryClient, slug: string): boolean {
  return queryClient.isMutating({ mutationKey: settingsKey(slug) }) > 0
}

function refreshAfterSave(queryClient: QueryClient, slug: string, error: Error | null): void {
  const status = error instanceof ApiError ? error.status : null
  // Reading again would be refused too, and that takes the screen away with what was typed on it.
  const refetchType = status === 401 || status === 404 ? "none" : "active"
  const groupKey = groupQuery(slug).queryKey
  if (error) void queryClient.invalidateQueries({ queryKey: settingsKey(slug), refetchType })
  // The settings say which court is the default one, and whether goalkeepers are rated.
  void queryClient.invalidateQueries({ queryKey: [...groupKey, "courts"], refetchType })
  void queryClient.invalidateQueries({ queryKey: [...groupKey, "players"], refetchType })
  if (status === 403) void queryClient.invalidateQueries({ queryKey: ACCESS_QUERY_KEY })
}
