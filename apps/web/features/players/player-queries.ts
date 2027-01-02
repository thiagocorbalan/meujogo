import {
  playerListSchema,
  playerPhotoSchema,
  playerSchema,
  playerWithAttributesListSchema,
  playerWithAttributesSchema,
  type CreatePlayerRequest,
  type CreatePlayersBatchRequest,
  type GroupSummary,
  type Player,
  type PlayerRating,
  type PlayerWithAttributes,
  type UpdateMyPlayerRequest,
  type UpdatePlayerRequest,
} from "@meujogo/shared"
import { useEffect } from "react"
import { queryOptions, useIsMutating, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { apiDelete, ApiError, apiGet, apiUpload, apiWrite } from "../../lib/api-client"
import { ACCESS_QUERY_KEY, apiQueryDefaults } from "../../lib/query-client"
import { AccountNotConfirmedError, withoutAccountChange } from "../../lib/account-errors"
import { confirmAccount, isStillSignedIn, useAccountId, type ConfirmAccount } from "../access/access-query"
import { isNotFound, markGroupUnavailable } from "../group-shell/group-queries"
import { seasonsKey } from "../seasons/season-queries"
import { dayRankingsKey } from "../sessions/session-keys"
import { compareForRating } from "./player-attributes"
import type { RatingBoard } from "./rating-board"

const playersPath = (slug: string) => `/groups/${slug}/players`
const attributesPath = (slug: string) => `${playersPath(slug)}/attributes`
export const playersKey = (slug: string) => ["groups", slug, "players"] as const

/** With the id of a session, who played in it and is not rated yet. */
export const unratedPlayersKey = (slug: string) => [...playersKey(slug), "unrated"] as const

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

/** Only the owner and the admins see the attributes, and who is without them: who is neither any more keeps no copy of them. */
export function useAttributesCleanup({ id, slug }: Pick<GroupSummary, "id" | "slug">, canManage: boolean): void {
  const queryClient = useQueryClient()

  useEffect(() => {
    if (canManage) return
    queryClient.removeQueries({ queryKey: playersQuery(slug, true).queryKey })
    queryClient.removeQueries({ queryKey: playerAttributesQuery(slug).queryKey })
    queryClient.removeQueries({ queryKey: unratedPlayersKey(slug) })
    dropUnsavedRatings(queryClient, id)
  }, [queryClient, id, slug, canManage])
}

type UnsavedRatings = { accountId: string; board: RatingBoard }

/** By the id, because the address can change before the person signs in again. */
const unsavedRatingsKey = (groupId: string) => ["unsaved-ratings", groupId]

export function keepUnsavedRatings(queryClient: QueryClient, groupId: string, unsaved: UnsavedRatings): void {
  // Signing in can take longer than a query without a screen lasts.
  queryClient.setQueryDefaults(unsavedRatingsKey(groupId), { gcTime: Infinity })
  queryClient.setQueryData(unsavedRatingsKey(groupId), unsaved)
}

/** What the same account had marked when its session ended. */
export function readUnsavedRatings(queryClient: QueryClient, groupId: string, accountId: string): RatingBoard | null {
  const unsaved = queryClient.getQueryData<UnsavedRatings>(unsavedRatingsKey(groupId))
  return unsaved?.accountId === accountId ? unsaved.board : null
}

export function dropUnsavedRatings(queryClient: QueryClient, groupId: string): void {
  queryClient.removeQueries({ queryKey: unsavedRatingsKey(groupId) })
}

export async function countActivePlayers(queryClient: QueryClient, slug: string): Promise<number> {
  const { players } = await queryClient.fetchQuery(playersQuery(slug, true))
  return players.filter(({ status }) => status === "active").length
}

/** For a write that changes the players, such as the link with an account. The rankings also show them. */
export function refreshPlayers(queryClient: QueryClient, slug: string): void {
  void queryClient.invalidateQueries({ queryKey: playersKey(slug) })
  void queryClient.invalidateQueries({ queryKey: seasonsKey(slug) })
  void queryClient.invalidateQueries({ queryKey: dayRankingsKey(slug) })
}

type PlayersMutation<Input, Output> = {
  /** For the notice that another account signed in. */
  unsaved: string | ((input: Input) => string)
  write: (input: Input, confirm: ConfirmAccount) => Promise<Output>
}

/** A write on the players of the group: refreshes the lists and, when refused by role, the access. */
export function usePlayersMutation<Input, Output>(slug: string, { unsaved, write }: PlayersMutation<Input, Output>) {
  const queryClient = useQueryClient()
  const accountId = useAccountId()
  const mutation = useMutation({
    mutationKey: playersKey(slug),
    mutationFn: async (input: Input) => {
      const confirm: ConfirmAccount = (left) => confirmAccount(queryClient, accountId, left)
      await confirm(typeof unsaved === "function" ? unsaved(input) : unsaved)
      return write(input, confirm)
    },
    networkMode: "always",
    onSettled: (_output, error) => {
      // Not sent. A write in steps puts by itself in the lists what it saved before the one that was not.
      if (error instanceof AccountNotConfirmedError) return
      refreshPlayers(queryClient, slug)
      if (isAccessRefused(error)) void queryClient.invalidateQueries({ queryKey: ACCESS_QUERY_KEY })
    },
  })
  return withoutAccountChange(mutation)
}

export const UNSAVED_RATINGS_TEXT = "O que estava marcado não foi salvo."

/** Rates many players at once, all or none, and only as the account that marked them. */
export function useRatePlayers(slug: string, accountId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: playersKey(slug),
    mutationFn: async (ratings: PlayerRating[]) => {
      await confirmAccount(queryClient, accountId, UNSAVED_RATINGS_TEXT)
      const { players } = await apiWrite("PUT", attributesPath(slug), playerWithAttributesListSchema, { ratings })
      if (isStillSignedIn(queryClient, accountId)) await storePlayers(queryClient, slug, players)
      return players
    },
    networkMode: "always",
    onSettled: async (_output, error) => {
      // Nothing was written, and a list read as somebody else could take the marks away.
      if (error instanceof AccountNotConfirmedError) return
      const status = statusOf(error)
      // Without the session or the role the list would be refused too, and the first takes the screen away.
      const isListRefused = status === 401 || status === 403
      const refresh = queryClient.invalidateQueries({
        queryKey: playersKey(slug),
        refetchType: isListRefused ? "none" : "active",
      })
      if (status === 403) void queryClient.invalidateQueries({ queryKey: ACCESS_QUERY_KEY })
      // Still saving until the new list tells who is gone.
      if (status === 404 || isPlayerRemoved(error)) await refresh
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

/** Puts a player that was just created or changed in the lists, without reading them again. */
export async function storePlayer(
  queryClient: QueryClient,
  slug: string,
  saved: PlayerWithAttributes,
  sender: string
): Promise<void> {
  if (!isStillSignedIn(queryClient, sender)) return
  const { queryKey } = playersQuery(slug, true)
  // Without a list, canceling its first read would leave the screen loading for good.
  if (queryClient.getQueryData(queryKey)) {
    await storePlayers(queryClient, slug, [saved])
    queryClient.setQueryData(queryKey, (list) =>
      !list || list.players.some(({ id }) => id === saved.id) ? list : { players: [...list.players, saved] }
    )
  }
  // The lists of the other screens are read again when they open, and not now.
  void queryClient.invalidateQueries({ queryKey: playersKey(slug), type: "inactive", refetchType: "none" })
}

/** Puts what the person changed in their own player in the lists of the group, whoever reads them. */
export async function storeMyPlayer(
  queryClient: QueryClient,
  slug: string,
  id: string,
  changes: Partial<Pick<Player, "name" | "nickname" | "avatarUrl">>
): Promise<void> {
  const queryKey = playersKey(slug)
  await queryClient.cancelQueries({ queryKey })
  queryClient.setQueriesData<{ players: Player[] }>(
    { queryKey },
    (list) => list && { players: list.players.map((player) => (player.id === id ? { ...player, ...changes } : player)) }
  )
  refreshPlayers(queryClient, slug)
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

export function updateMyPlayer(slug: string, changes: UpdateMyPlayerRequest): Promise<Player> {
  return apiWrite("PATCH", `${playersPath(slug)}/me`, playerSchema, changes)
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

/** The account behind the player was deleted, so the API refuses every change in it. */
export function isPlayerRemoved(error: unknown): boolean {
  return error instanceof ApiError && error.code === "player_removed"
}

export function statusOf(error: unknown): number | null {
  return error instanceof ApiError ? error.status : null
}
