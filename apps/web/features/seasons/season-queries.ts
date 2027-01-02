import {
  seasonClosingPreviewSchema,
  seasonListSchema,
  seasonRankingSchema,
  seasonSchema,
  type CloseSeasonRequest,
  type GroupDetail,
  type Season,
} from "@meujogo/shared"
import { queryOptions, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { MAYBE_SAVED } from "../../lib/account-errors"
import { ApiError, apiGet, apiWrite, codeOf, mayHaveBeenWritten } from "../../lib/api-client"
import { ACCESS_QUERY_KEY, apiQueryDefaults } from "../../lib/query-client"
import { wasRead } from "../../lib/use-doubt"
import { confirmAccount, isStillSignedIn } from "../access/access-query"
import { groupQuery, isNotFound } from "../group-shell/group-queries"

const seasonsPath = (slug: string) => `/groups/${slug}/seasons`

/** What the keys of the seasons, and of their rankings, start with. */
export const seasonsKey = (slug: string) => ["groups", slug, "seasons"] as const
const rankingsKey = (slug: string) => [...seasonsKey(slug), "ranking"] as const
const closingKey = (slug: string) => ["groups", slug, "season-closing"] as const

/** The open one first, and then from the newest to the oldest. */
export function seasonsQuery(slug: string) {
  return queryOptions({
    queryKey: [...seasonsKey(slug), "list"],
    queryFn: ({ client }) =>
      rereadingRefused(client, slug, async () => {
        const { seasons } = await apiGet(seasonsPath(slug), seasonListSchema)
        followOpenSeason(client, slug, seasons)
        return seasons
      }),
    ...apiQueryDefaults,
    // Off by default for `networkMode: "always"`.
    refetchOnReconnect: true,
  })
}

/** When somebody else closed the season, the group has the name of the old one, and its ranking lacks the champions. */
function followOpenSeason(client: QueryClient, slug: string, seasons: readonly Season[]): void {
  const known = client.getQueryData(groupQuery(slug).queryKey)?.season.id
  const isKnownClosed = seasons.some(({ id, status }) => id === known && status === "closed")
  if (!isKnownClosed) return
  void client.invalidateQueries({ queryKey: rankingsKey(slug) })
  rereadGroup(client, slug)
}

type RankingFilter = { seasonId: string; includeGuests: boolean }

export function seasonRankingQuery(slug: string, { seasonId, includeGuests }: RankingFilter) {
  const path = `${seasonsPath(slug)}/${seasonId}/ranking?includeGuests=${String(includeGuests)}`
  return queryOptions({
    queryKey: [...rankingsKey(slug), seasonId, { includeGuests }],
    queryFn: ({ client }) => rereadingRefused(client, slug, () => apiGet(path, seasonRankingSchema)),
    ...apiQueryDefaults,
    refetchOnReconnect: true,
  })
}

export const SEASON_CLOSED = "season_already_closed"

/** What closing the season would save now. Never kept, because any session changes it. */
export function seasonClosingPreviewQuery(slug: string, seasonId: string) {
  return queryOptions({
    queryKey: [...closingKey(slug), "preview", seasonId],
    queryFn: ({ client }) =>
      rereadingRefused(client, slug, () =>
        apiGet(`${seasonsPath(slug)}/${seasonId}/closing-preview`, seasonClosingPreviewSchema)
      ),
    ...apiQueryDefaults,
    staleTime: 0,
    gcTime: 0,
  })
}

/** What is refused tells that something else, already read, is old. */
async function rereadingRefused<Data>(client: QueryClient, slug: string, read: () => Promise<Data>): Promise<Data> {
  try {
    return await read()
  } catch (error) {
    if (codeOf(error) === SEASON_CLOSED) startSeasonsOver(client, slug)
    rereadRefused(client, slug, error)
    throw error
  }
}

function rereadRefused(client: QueryClient, slug: string, error: unknown): void {
  // The same answer comes when it is the group that is gone.
  if (isNotFound(error)) rereadGroup(client, slug)
  if (error instanceof ApiError && error.status === 403) void client.invalidateQueries({ queryKey: ACCESS_QUERY_KEY })
}

/** It has the name of the open season. */
function rereadGroup(client: QueryClient, slug: string): void {
  void client.invalidateQueries({ queryKey: groupQuery(slug).queryKey, exact: true })
}

/** Without what was read before, in which the season that closed would still be the open one. */
function startSeasonsOver(client: QueryClient, slug: string): void {
  void client.resetQueries({ queryKey: seasonsKey(slug) })
  rereadGroup(client, slug)
}

type CloseSeasonOptions = {
  slug: string
  seasonId: string
  accountId: string
  /** Runs also when the screen that asked is gone. */
  onClosed: (next: Season) => void
}

/**
 * Closing again a season that is already closed answers with the one that followed it, so any try can be repeated, as
 * long as it is of the same season.
 */
export function useCloseSeason({ slug, seasonId, accountId, onClosed }: CloseSeasonOptions) {
  const queryClient = useQueryClient()
  const [isInDoubt, setIsInDoubt] = useState(false)
  const closing = useMutation({
    mutationKey: closingKey(slug),
    mutationFn: async (request: CloseSeasonRequest) => {
      await confirmAccount(queryClient, accountId, isInDoubt ? MAYBE_SAVED : "A temporada não foi encerrada.")
      const next = await apiWrite("POST", `${seasonsPath(slug)}/${seasonId}/close`, seasonSchema, request)
      // Not in `onSuccess`, which would have the account of the last render.
      if (!isStillSignedIn(queryClient, accountId)) return
      storeOpenSeason(queryClient, slug, next)
      startSeasonsOver(queryClient, slug)
      onClosed(next)
    },
    networkMode: "always",
    onError: (error) => {
      rereadRefused(queryClient, slug, error)
      if (mayHaveClosed(error)) {
        setIsInDoubt(true)
        void queryClient.invalidateQueries({ queryKey: seasonsKey(slug) })
        rereadGroup(queryClient, slug)
      } else if (wasRead(error)) {
        setIsInDoubt(false)
        void queryClient.invalidateQueries({ queryKey: seasonClosingPreviewQuery(slug, seasonId).queryKey })
      }
    },
  })
  return {
    ...closing,
    /** Whether a try got no answer, and none after it told what came out of it. */
    isInDoubt,
  }
}

function storeOpenSeason(client: QueryClient, slug: string, { id, name, startsOn }: Season): void {
  client.setQueryData(groupQuery(slug).queryKey, (group: GroupDetail | null | undefined) =>
    group ? { ...group, season: { id, name, startsOn } } : group
  )
}

/** The season was busy, so the API gave up before it changed anything. */
export function isSeasonBusy(error: Error): boolean {
  return codeOf(error) === "seasons_busy"
}

/** A failure of the API itself proves nothing either, except when it is that the season was busy. */
export function mayHaveClosed(error: Error): boolean {
  if (mayHaveBeenWritten(error)) return true
  return error instanceof ApiError && error.status >= 500 && !isSeasonBusy(error)
}

/** Read at the moment of a tap, because a second one can come before the screen is drawn again. */
export function isClosingSeason(client: QueryClient, slug: string): boolean {
  return client.isMutating({ mutationKey: closingKey(slug) }) > 0
}
