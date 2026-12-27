import {
  playerListSchema,
  playerPhotoSchema,
  playerWithAttributesListSchema,
  playerWithAttributesSchema,
  type CreatePlayerRequest,
  type CreatePlayersBatchRequest,
  type Player,
  type PlayerRating,
  type PlayerWithAttributes,
  type UpdatePlayerRequest,
} from "@meujogo/shared"
import { queryOptions, useIsMutating, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { apiDelete, ApiError, apiGet, apiUpload, apiWrite } from "../../lib/api-client"
import { ACCESS_QUERY_KEY, apiQueryDefaults } from "../../lib/query-client"
import { isNotFound, markGroupUnavailable } from "../group-shell/group-queries"
import { compareForRating } from "./player-attributes"

const playersPath = (slug: string) => `/groups/${slug}/players`
const attributesPath = (slug: string) => `${playersPath(slug)}/attributes`
const playersKey = (slug: string) => ["groups", slug, "players"] as const

/** Every player of the group; the attributes come only for who can manage them. */
export function playersQuery(slug: string, canManage: boolean) {
  return queryOptions({
    queryKey: [...playersKey(slug), canManage ? "with-attributes" : "all"],
    queryFn: async ({ client }): Promise<{ players: (Player | PlayerWithAttributes)[] }> => {
      try {
        return await apiGet(playersPath(slug), canManage ? playerWithAttributesListSchema : playerListSchema)
      } catch (error) {
        if (isNotFound(error)) await markGroupUnavailable(client, slug)
        throw error
      }
    },
    ...apiQueryDefaults,
  })
}

/** Who can be rated, with who is not rated yet first. */
export function playerAttributesQuery(slug: string) {
  return queryOptions({
    queryKey: [...playersKey(slug), "attributes"],
    queryFn: async ({ client }) => {
      try {
        return await apiGet(attributesPath(slug), playerWithAttributesListSchema)
      } catch (error) {
        if (isNotFound(error)) await markGroupUnavailable(client, slug)
        if (statusOf(error) === 403) void client.invalidateQueries({ queryKey: ACCESS_QUERY_KEY })
        throw error
      }
    },
    ...apiQueryDefaults,
  })
}

export async function countActivePlayers(queryClient: QueryClient, slug: string): Promise<number> {
  const { players } = await queryClient.fetchQuery(playersQuery(slug, true))
  return players.filter(({ status }) => status === "active").length
}

/** A write on the players of the group: refreshes the lists and, when refused by role, the access. */
export function usePlayersMutation<Input, Output>(slug: string, write: (input: Input) => Promise<Output>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: playersKey(slug),
    mutationFn: write,
    networkMode: "always",
    onSettled: (_output, error) => {
      void queryClient.invalidateQueries({ queryKey: playersKey(slug) })
      if (isAccessRefused(error)) void queryClient.invalidateQueries({ queryKey: ACCESS_QUERY_KEY })
    },
  })
}

/** Rates many players at once, all or none. What was marked on the screen outlives every failure. */
export function useRatePlayers(slug: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: playersKey(slug),
    mutationFn: async (ratings: PlayerRating[]) => {
      const { players } = await apiWrite("PUT", attributesPath(slug), playerWithAttributesListSchema, { ratings })
      await storePlayers(queryClient, slug, players)
      return players
    },
    networkMode: "always",
    onSettled: async (_output, error) => {
      const status = statusOf(error)
      // Without the session or the role the list would be refused too, and the first takes the screen away.
      const isListRefused = status === 401 || status === 403
      const refresh = queryClient.invalidateQueries({
        queryKey: playersKey(slug),
        refetchType: isListRefused ? "none" : "active",
      })
      if (status === 403) void queryClient.invalidateQueries({ queryKey: ACCESS_QUERY_KEY })
      // Still saving until the new list tells who is gone.
      if (status === 404) await refresh
    },
  })
}

/** Puts what the API answered in every list, and drops the reads that started before it. */
async function storePlayers(queryClient: QueryClient, slug: string, saved: readonly PlayerWithAttributes[]): Promise<void> {
  await queryClient.cancelQueries({ queryKey: playersKey(slug) })
  const savedById = new Map(saved.map((player) => [player.id, player]))
  queryClient.setQueryData(playersQuery(slug, true).queryKey, (list) =>
    list && { players: list.players.map((player) => savedById.get(player.id) ?? player) }
  )
  queryClient.setQueryData(playerAttributesQuery(slug).queryKey, (list) =>
    list && { players: list.players.map((player) => savedById.get(player.id) ?? player).toSorted(compareForRating) }
  )
}

export function useIsSavingPlayers(slug: string): boolean {
  return useIsMutating({ mutationKey: playersKey(slug) }) > 0
}

export function createPlayer(slug: string, player: CreatePlayerRequest): Promise<PlayerWithAttributes> {
  return apiWrite("POST", playersPath(slug), playerWithAttributesSchema, player)
}

export async function createPlayersBatch(slug: string, batch: CreatePlayersBatchRequest): Promise<PlayerWithAttributes[]> {
  const { players } = await apiWrite("POST", `${playersPath(slug)}/batch`, playerWithAttributesListSchema, batch)
  return players
}

export function updatePlayer(slug: string, id: string, changes: UpdatePlayerRequest): Promise<PlayerWithAttributes> {
  return apiWrite("PATCH", `${playersPath(slug)}/${id}`, playerWithAttributesSchema, changes)
}

export function deactivatePlayer(slug: string, id: string): Promise<PlayerWithAttributes> {
  return apiWrite("POST", `${playersPath(slug)}/${id}/deactivate`, playerWithAttributesSchema)
}

export function reactivatePlayer(slug: string, id: string): Promise<PlayerWithAttributes> {
  return apiWrite("POST", `${playersPath(slug)}/${id}/reactivate`, playerWithAttributesSchema)
}

export function deletePlayer(slug: string, id: string): Promise<void> {
  return apiDelete(`${playersPath(slug)}/${id}`)
}

export async function uploadPlayerPhoto(slug: string, id: string, photo: File): Promise<string> {
  const { avatarUrl } = await apiUpload(`${playersPath(slug)}/${id}/photo`, photo, playerPhotoSchema)
  return avatarUrl
}

function isAccessRefused(error: Error | null): boolean {
  return [401, 403, 404].includes(statusOf(error) ?? 0)
}

function statusOf(error: unknown): number | null {
  return error instanceof ApiError ? error.status : null
}
