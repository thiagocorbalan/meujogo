import { memberListSchema, memberSchema, type AssignableRole, type Member } from "@meujogo/shared"
import { queryOptions, useIsMutating, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { apiDelete, ApiError, apiGet, apiWrite, mayHaveBeenWritten } from "../../lib/api-client"
import { ACCESS_QUERY_KEY, apiQueryDefaults } from "../../lib/query-client"
import { accessQuery } from "../access/access-query"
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

export type MemberAction =
  | { type: "role"; member: Member; role: AssignableRole }
  | { type: "unlink" | "remove" | "transfer"; member: Member }

/** The person left the group before the write got there. */
export class MemberGoneError extends Error {
  constructor() {
    super("The member is not in the group any more")
    this.name = "MemberGoneError"
  }
}

export function useMemberAction(slug: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: membersKey(slug),
    mutationFn: (action: MemberAction) => write(queryClient, slug, action),
    networkMode: "always",
    onSuccess: (_output, action) => storeAction(queryClient, slug, action),
    onSettled: (_output, error, { type }) => {
      const isRefused = error instanceof ApiError && error.status === 403
      void queryClient.invalidateQueries({ queryKey: membersKey(slug) })
      if (type === "unlink" || type === "remove") refreshPlayers(queryClient, slug)
      if (isRefused || (type === "transfer" && !error)) {
        void queryClient.invalidateQueries({ queryKey: ACCESS_QUERY_KEY })
        void queryClient.invalidateQueries({ queryKey: groupQuery(slug).queryKey, exact: true })
      }
    },
  })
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

async function send(slug: string, action: MemberAction): Promise<void> {
  const memberPath = `${membersPath(slug)}/${action.member.id}`
  if (action.type === "role") await apiWrite("PATCH", memberPath, memberSchema, { role: action.role })
  else if (action.type === "unlink") await apiDelete(`${memberPath}/player`)
  else if (action.type === "remove") await apiDelete(memberPath)
  else await apiWrite("POST", `${groupPath(slug)}/ownership-transfer`, memberSchema, { memberId: action.member.id })
}

async function readAgain(queryClient: QueryClient, slug: string): Promise<Member[] | null> {
  const query = membersQuery(slug)
  // A read from before the write would answer with what was there before it.
  await queryClient.cancelQueries({ queryKey: query.queryKey })
  return queryClient.fetchQuery({ ...query, staleTime: 0 }).catch(() => null)
}

function isDone(action: MemberAction, members: readonly Member[]): boolean {
  const current = members.find(({ id }) => id === action.member.id)
  if (action.type === "remove") return !current
  if (!current) return false
  if (action.type === "role") return current.role === action.role
  return action.type === "unlink" ? current.player === null : current.role === "owner"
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
  if (action.type === "remove") return members.filter(({ id }) => id !== action.member.id)
  return members.map((member) => {
    if (member.id !== action.member.id) {
      return action.type === "transfer" && member.role === "owner" ? { ...member, role: "admin" } : member
    }
    if (action.type === "role") return { ...member, role: action.role }
    return action.type === "unlink" ? { ...member, player: null } : { ...member, role: "owner" }
  })
}
