import { memberListSchema, memberSchema, type AssignableRole, type Member } from "@meujogo/shared"
import { queryOptions, useIsMutating, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { apiDelete, ApiError, apiGet, apiWrite, mayHaveBeenWritten } from "../../lib/api-client"
import { AccountNotConfirmedError, withoutAccountChange } from "../../lib/account-errors"
import { ACCESS_QUERY_KEY, apiQueryDefaults } from "../../lib/query-client"
import { accessQuery, confirmAccount, isStillSignedIn, useAccountId } from "../access/access-query"
import { groupQuery, isNotFound, markGroupUnavailable } from "../group-shell/group-queries"
import { refreshPlayers } from "../players/player-queries"

const groupPath = (slug: string) => `/groups/${slug}`
const membersPath = (slug: string) => `${groupPath(slug)}/members`
const membersKey = (slug: string) => ["groups", slug, "members"] as const

/** Everybody in the group, in the order of the API: by role and then by name. */
export function membersQuery(slug: string) {
  return queryOptions({
    queryKey: membersKey(slug),
    queryFn: async ({ client }) => {
      try {
        const { members } = await apiGet(membersPath(slug), memberListSchema)
        return members
      } catch (error) {
        if (isNotFound(error)) await markGroupUnavailable(client, slug)
        throw error
      }
    },
    ...apiQueryDefaults,
  })
}

/** For a write elsewhere that changes how a member shows up, such as the name of the player. */
export function refreshMembers(queryClient: QueryClient, slug: string): void {
  void queryClient.invalidateQueries({ queryKey: membersKey(slug) })
}

export type MemberAction =
  | { type: "role"; member: Member; role: AssignableRole }
  | { type: "unlink" | "remove" | "transfer"; member: Member }

/** What else each action changes, besides the members. */
const SIDE_EFFECTS: Record<MemberAction["type"], { players: boolean; access: boolean }> = {
  role: { players: false, access: false },
  unlink: { players: true, access: false },
  remove: { players: true, access: false },
  transfer: { players: false, access: true },
}

/** For whoever signed in since then, so without the name of the member. */
const UNSAVED: Record<MemberAction["type"], string> = {
  role: "O papel não mudou.",
  unlink: "O vínculo não foi desfeito.",
  remove: "Ninguém foi removido do grupo.",
  transfer: "O grupo não foi transferido.",
}

/** The person left the group before the write got there. */
export class MemberGoneError extends Error {
  constructor() {
    super("The member is not in the group any more")
    this.name = "MemberGoneError"
  }
}

export function useMemberAction(slug: string) {
  const queryClient = useQueryClient()
  const accountId = useAccountId()
  const mutation = useMutation({
    mutationKey: membersKey(slug),
    mutationFn: async (action: MemberAction) => {
      await confirmAccount(queryClient, accountId, UNSAVED[action.type])
      await write(queryClient, slug, action)
      // Not in `onSuccess`, which would have the account of the last render.
      if (isStillSignedIn(queryClient, accountId)) storeAction(queryClient, slug, action)
    },
    networkMode: "always",
    onSettled: (_output, error, { type }) => {
      // Nothing was sent.
      if (error instanceof AccountNotConfirmedError) return
      const status = error instanceof ApiError ? error.status : null
      void queryClient.invalidateQueries({ queryKey: membersKey(slug) })
      if (SIDE_EFFECTS[type].players) refreshPlayers(queryClient, slug)
      // Even without an answer: the group may have changed hands.
      if (SIDE_EFFECTS[type].access || status === 403) refreshAccess(queryClient, slug, status)
    },
  })
  return withoutAccountChange(mutation)
}

function refreshAccess(queryClient: QueryClient, slug: string, status: number | null): void {
  // Reading again would be refused too, and that takes the screen away.
  const refetchType = status === 401 || status === 404 ? "none" : "active"
  void queryClient.invalidateQueries({ queryKey: ACCESS_QUERY_KEY, refetchType })
  void queryClient.invalidateQueries({ queryKey: groupQuery(slug).queryKey, exact: true, refetchType })
}

export function useIsSavingMembers(slug: string): boolean {
  return useIsMutating({ mutationKey: membersKey(slug) }) > 0
}

/** Read at the moment of a tap, because a second one can come before the screen is drawn again. */
export function isSavingMembers(queryClient: QueryClient, slug: string): boolean {
  return queryClient.isMutating({ mutationKey: membersKey(slug) }) > 0
}

/** When the answer is lost, or the member is not found, the list tells what became of the write. */
async function write(queryClient: QueryClient, slug: string, action: MemberAction): Promise<void> {
  try {
    await send(slug, action)
  } catch (error) {
    if (!(error instanceof Error) || !(isNotFound(error) || mayHaveBeenWritten(error))) throw error
    const members = await readAgain(queryClient, slug)
    if (!members) throw error
    if (isDone(action, members)) return
    if (!members.some(({ id }) => id === action.member.id)) throw new MemberGoneError()
    throw error
  }
}

function send(slug: string, action: MemberAction): Promise<Member | void> {
  const memberPath = `${membersPath(slug)}/${action.member.id}`
  switch (action.type) {
    case "role":
      return apiWrite("PATCH", memberPath, memberSchema, { role: action.role })
    case "unlink":
      return apiDelete(`${memberPath}/player`)
    case "remove":
      return apiDelete(memberPath)
    case "transfer":
      return apiWrite("POST", `${groupPath(slug)}/ownership-transfer`, memberSchema, { memberId: action.member.id })
  }
}

async function readAgain(queryClient: QueryClient, slug: string): Promise<Member[] | null> {
  const query = membersQuery(slug)
  // A read from before the write would answer with what was there before it.
  await queryClient.cancelQueries({ queryKey: query.queryKey })
  return queryClient.fetchQuery({ ...query, staleTime: 0 }).catch(() => null)
}

function isDone(action: MemberAction, members: readonly Member[]): boolean {
  const current = members.find(({ id }) => id === action.member.id)
  switch (action.type) {
    case "role":
      return current?.role === action.role
    case "unlink":
      return current?.player === null
    case "remove":
      return !current
    case "transfer":
      return current?.role === "owner"
  }
}

/** Shows what was written at once, whatever happens to the reads that come after it. */
function storeAction(queryClient: QueryClient, slug: string, action: MemberAction): void {
  queryClient.setQueryData(membersQuery(slug).queryKey, (members) => members && applyAction(members, action))
  if (action.type !== "transfer") return
  queryClient.setQueryData(accessQuery.queryKey, (access) =>
    access?.status === "signed_in"
      ? { ...access, groups: access.groups.map((group) => (group.slug === slug ? { ...group, role: "admin" as const } : group)) }
      : access
  )
}

function applyAction(members: readonly Member[], action: MemberAction): Member[] {
  const change = (changes: Partial<Member>) =>
    members.map((member) => (member.id === action.member.id ? { ...member, ...changes } : member))
  switch (action.type) {
    case "role":
      return change({ role: action.role })
    case "unlink":
      return change({ player: null })
    case "remove":
      return members.filter(({ id }) => id !== action.member.id)
    case "transfer":
      return change({ role: "owner" }).map((member) =>
        member.role === "owner" && member.id !== action.member.id ? { ...member, role: "admin" } : member
      )
  }
}
