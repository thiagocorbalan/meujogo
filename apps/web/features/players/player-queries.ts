import {
  playerListSchema,
  playerPhotoSchema,
  playerWithAttributesListSchema,
  playerWithAttributesSchema,
  type CreatePlayerRequest,
  type CreatePlayersBatchRequest,
  type Player,
  type PlayerWithAttributes,
  type UpdatePlayerRequest,
} from "@meujogo/shared"
import { queryOptions, useIsMutating, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { apiDelete, ApiError, apiGet, apiUpload, apiWrite } from "../../lib/api-client"
import { ACCESS_QUERY_KEY, apiQueryDefaults } from "../../lib/query-client"
import { isNotFound, markGroupUnavailable } from "../group-shell/group-queries"

const playersPath = (slug: string) => `/groups/${slug}/players`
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

/** Without an answer from the API itself, what was sent may have been written: repeating it could duplicate it. */
export function mayHaveBeenWritten(error: Error): boolean {
  return !(error instanceof ApiError && error.code !== null)
}

function isAccessRefused(error: Error | null): boolean {
  return error instanceof ApiError && [401, 403, 404].includes(error.status)
}
