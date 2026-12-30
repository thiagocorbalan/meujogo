import {
  venueListSchema,
  venueSchema,
  type CreateVenueRequest,
  type UpdateVenueRequest,
  type Venue,
} from "@meujogo/shared"
import { queryOptions, useIsMutating, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { AccountNotConfirmedError } from "../../lib/account-errors"
import { apiDelete, ApiError, apiGet, apiWrite } from "../../lib/api-client"
import { ACCESS_QUERY_KEY, apiQueryDefaults } from "../../lib/query-client"
import { confirmAccount, isStillSignedIn, useAccountEmail, type ConfirmAccount } from "../access/access-query"
import { isNotFound, markGroupUnavailable, settingsKey } from "../group-shell/group-queries"

const courtsPath = (slug: string) => `/groups/${slug}/venues`
export const courtsKey = (slug: string) => ["groups", slug, "courts"] as const

/** Every court of the group, archived ones included. */
export function courtsQuery(slug: string) {
  return queryOptions({
    queryKey: [...courtsKey(slug), "list"],
    queryFn: async ({ client }) => {
      try {
        return await listCourts(slug)
      } catch (error) {
        if (isNotFound(error)) await markGroupUnavailable(client, slug)
        throw error
      }
    },
    ...apiQueryDefaults,
  })
}

export async function listCourts(slug: string): Promise<Venue[]> {
  const { venues } = await apiGet(courtsPath(slug), venueListSchema)
  return venues
}

type CourtsMutation<Input, Output> = {
  /** For the notice that another account signed in. A function is read when the write is asked for. */
  unsaved: string | (() => string)
  write: (input: Input, confirm: ConfirmAccount) => Promise<Output>
}

/** A write on the courts of the group: refreshes the list and, when refused by role, the access. */
export function useCourtsMutation<Input, Output>(slug: string, { unsaved, write }: CourtsMutation<Input, Output>) {
  const queryClient = useQueryClient()
  const email = useAccountEmail()
  return useMutation({
    mutationKey: courtsKey(slug),
    mutationFn: async (input: Input) => {
      const confirm: ConfirmAccount = (left) => confirmAccount(queryClient, email, left)
      await confirm(typeof unsaved === "function" ? unsaved() : unsaved)
      return write(input, confirm)
    },
    networkMode: "always",
    onSettled: (_output, error) => refreshAfterWrite(queryClient, slug, error),
  })
}

export function refreshAfterWrite(queryClient: QueryClient, slug: string, error: unknown): void {
  // Not sent, and what was saved before it is already in the list.
  if (error instanceof AccountNotConfirmedError) return
  const status = error instanceof ApiError ? error.status : null
  // Reading again would be refused too, and that takes the screen away with what was typed on it.
  const isScreenAtRisk = status === 401 || status === 404
  void queryClient.invalidateQueries({ queryKey: courtsKey(slug), refetchType: isScreenAtRisk ? "none" : "active" })
  // The default court is one of the settings.
  if (!isScreenAtRisk) void queryClient.invalidateQueries({ queryKey: settingsKey(slug) })
  if (status === 403) void queryClient.invalidateQueries({ queryKey: ACCESS_QUERY_KEY })
}

export function useIsSavingCourts(slug: string): boolean {
  return useIsMutating({ mutationKey: courtsKey(slug) }) > 0
}

/** Read at the moment of a tap, because a second one can come before the screen is drawn again. */
export function isSavingCourts(queryClient: QueryClient, slug: string): boolean {
  return queryClient.isMutating({ mutationKey: courtsKey(slug) }) > 0
}

/** Puts what the API answered in the list, so the screen does not go back to the old values while it reads again. */
export async function storeCourt(queryClient: QueryClient, slug: string, saved: Venue, sender: string): Promise<void> {
  // Canceling would stop what the next account is reading.
  if (!isStillSignedIn(queryClient, sender)) return
  const { queryKey } = courtsQuery(slug)
  await queryClient.cancelQueries({ queryKey })
  queryClient.setQueryData(queryKey, (courts) => {
    if (!courts) return courts
    const others = courts.map((court) => (saved.isDefault ? { ...court, isDefault: false } : court))
    return others.some(({ id }) => id === saved.id)
      ? others.map((court) => (court.id === saved.id ? saved : court))
      : [...others, saved]
  })
}

export function forgetCourt(queryClient: QueryClient, slug: string, id: string): void {
  queryClient.setQueryData(courtsQuery(slug).queryKey, (courts) => courts?.filter((court) => court.id !== id))
}

export function createCourt(slug: string, court: CreateVenueRequest): Promise<Venue> {
  return apiWrite("POST", courtsPath(slug), venueSchema, court)
}

export function updateCourt(slug: string, id: string, changes: UpdateVenueRequest): Promise<Venue> {
  return apiWrite("PATCH", `${courtsPath(slug)}/${id}`, venueSchema, changes)
}

export function makeCourtDefault(slug: string, id: string): Promise<Venue> {
  return apiWrite("POST", `${courtsPath(slug)}/${id}/default`, venueSchema)
}

export function archiveCourt(slug: string, id: string): Promise<Venue> {
  return apiWrite("POST", `${courtsPath(slug)}/${id}/archive`, venueSchema)
}

export function unarchiveCourt(slug: string, id: string): Promise<Venue> {
  return apiWrite("POST", `${courtsPath(slug)}/${id}/unarchive`, venueSchema)
}

export function deleteCourt(slug: string, id: string): Promise<void> {
  return apiDelete(`${courtsPath(slug)}/${id}`)
}
