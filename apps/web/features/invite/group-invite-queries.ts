import { groupInviteSchema, type GroupInvite } from "@meujogo/shared"
import { queryOptions, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { ApiError, apiGet, apiWrite, mayHaveBeenWritten } from "../../lib/api-client"
import { ACCESS_QUERY_KEY, apiQueryDefaults } from "../../lib/query-client"
import { confirmAccount, isStillSignedIn } from "../access/access-query"
import { isNotFound, markGroupUnavailable } from "../group-shell/group-queries"

type Invite = GroupInvite["invite"]

const groupInvitePath = (slug: string) => `/groups/${slug}/invite`
const groupInviteKey = (slug: string) => ["groups", slug, "invite"] as const

/** The link that is valid now, or `null`. Always read again, because another admin can replace it. */
export function groupInviteQuery(slug: string) {
  return queryOptions({
    queryKey: groupInviteKey(slug),
    queryFn: async ({ client }): Promise<Invite> => {
      try {
        return await readInvite(slug)
      } catch (error) {
        if (isNotFound(error)) await markGroupUnavailable(client, slug)
        rereadRoleIfRefused(client, error)
        throw error
      }
    },
    ...apiQueryDefaults,
    staleTime: 0,
  })
}

/** Makes a link in the place of `replaced`, which stops working. */
export function useCreateInvite(slug: string, accountId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: groupInviteKey(slug),
    mutationFn: async (replaced: string | null) => {
      const confirm = () => confirmAccount(queryClient, accountId, "O link não foi gerado.")
      await confirm()
      const invite = await createInvite(slug, replaced, confirm)
      if (!isStillSignedIn(queryClient, accountId)) return
      // A read from before the new link could still arrive and bring the old one back.
      await queryClient.cancelQueries({ queryKey: groupInviteKey(slug) })
      queryClient.setQueryData(groupInviteQuery(slug).queryKey, invite)
    },
    networkMode: "always",
    onError: (error) => rereadRoleIfRefused(queryClient, error),
  })
}

/** Read at the moment of a tap, because a second one can come before the screen is drawn again. */
export function isCreatingInvite(queryClient: QueryClient, slug: string): boolean {
  return queryClient.isMutating({ mutationKey: groupInviteKey(slug) }) > 0
}

async function createInvite(slug: string, replaced: string | null, confirm: () => Promise<unknown>): Promise<Invite> {
  if (replaced === null) {
    // Another admin can have made one since, and maybe has already sent it.
    const existing = await readInvite(slug)
    if (existing) return existing
    // Again, because somebody else can sign in while it is read.
    await confirm()
  }
  try {
    return (await apiWrite("POST", groupInvitePath(slug), groupInviteSchema)).invite
  } catch (error) {
    if (!(error instanceof Error) || !mayHaveBeenWritten(error)) throw error
    const current = await readInvite(slug).catch(() => null)
    if (!current || current.token === replaced) throw error
    return current
  }
}

async function readInvite(slug: string): Promise<Invite> {
  return (await apiGet(groupInvitePath(slug), groupInviteSchema)).invite
}

function rereadRoleIfRefused(client: QueryClient, error: unknown): void {
  if (error instanceof ApiError && error.status === 403) void client.invalidateQueries({ queryKey: ACCESS_QUERY_KEY })
}
