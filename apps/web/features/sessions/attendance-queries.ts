import {
  attendanceResponseSchema,
  type AttendancePlayer,
  type AttendanceResponse,
  type Session,
} from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import {
  queryOptions,
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query"
import { apiGet, apiWrite, codeOf, errorText, isSessionOver, ApiError } from "../../lib/api-client"
import { ACCESS_QUERY_KEY, apiQueryDefaults } from "../../lib/query-client"
import { accessQuery, confirmAccount } from "../access/access-query"
import { isNotFound } from "../group-shell/group-queries"
import { displayName } from "../players/player-names"
import { refreshPlayers } from "../players/player-queries"
import { expectedStatus, type AttendanceChange } from "./attendance-choices"
import { refreshAfterRefusal, sessionQuery, sessionsKey, sessionsPath } from "./session-queries"

export type AttendanceWrite = { player: AttendancePlayer; change: AttendanceChange }

/** With the account that asked, because a write on its way takes the options of the last render, of any account. */
type SignedWrite = AttendanceWrite & { sender: string }

const sessionPathOf = (slug: string, id: string) => `${sessionsPath(slug)}/${id}`
/** Apart from the key of the sessions, because marking somebody does not hold what is done with the game. */
const writesKey = (slug: string, id: string) => ["groups", slug, "attendance-writes", id] as const

export function attendanceQuery(slug: string, id: string) {
  return queryOptions({
    queryKey: [...sessionsKey(slug), "attendance", id],
    queryFn: async ({ client }) => {
      try {
        return await apiGet(`${sessionPathOf(slug, id)}/attendance`, attendanceResponseSchema)
      } catch (error) {
        if (isNotFound(error)) void client.invalidateQueries({ queryKey: sessionQuery(slug, id).queryKey })
        throw error
      }
    },
    ...apiQueryDefaults,
    // The others answer all the time.
    staleTime: 0,
  })
}

/** The list as the API gave it, with each change still on its way already on the row of its player. */
export function useAttendance(slug: string, session: Session) {
  const { data, dataUpdatedAt, error, refetch } = useQuery(attendanceQuery(slug, session.id))
  const writes = useMutationState({
    filters: { mutationKey: writesKey(slug, session.id), status: "pending" },
    select: ({ state }) => state.variables as AttendanceWrite,
  })
  const changes = new Map(writes.map(({ player, change }) => [player.id, change]))

  return {
    attendance: data && { ...data, players: data.players.map((player) => withChange(player, changes.get(player.id), session)) },
    /** By the clock of the device, for how long ago `serverNow` was. */
    readAt: dataUpdatedAt,
    savingIds: new Set(changes.keys()),
    error,
    reload: () => void refetch(),
  }
}

function withChange(player: AttendancePlayer, change: AttendanceChange | undefined, session: Session): AttendancePlayer {
  return change ? { ...player, status: expectedStatus(player, change, session), queuePosition: null } : player
}

/** Saves one change per player at a time: another one before the answer is a second tap. */
export function useSaveAttendance(slug: string, id: string, email: string): (write: AttendanceWrite) => void {
  const queryClient = useQueryClient()
  const mutationKey = writesKey(slug, id)
  const { mutate } = useMutation({
    mutationKey,
    mutationFn: async (write: SignedWrite) => {
      await confirmAccount(queryClient, write.sender)
      return sendWrite(sessionPathOf(slug, id), write)
    },
    networkMode: "always",
    onSuccess: async (saved, { sender }) => {
      // Canceling would stop what the next account is reading.
      if (!isStillSignedIn(queryClient, sender)) return
      await queryClient.cancelQueries({ queryKey: attendanceQuery(slug, id).queryKey })
      if (!isStillSignedIn(queryClient, sender)) return
      storeAttendance(queryClient, slug, id, saved)
      // An injury, and the end of one, also change the player.
      refreshPlayers(queryClient, slug)
    },
    onError: (error, { player, sender }) => {
      const description = isStillSignedIn(queryClient, sender) ? unchangedText(player) : undefined
      toast.error(refusalText(error), { description })
      refreshAfterRefusal(queryClient, slug, error)
      if (isSessionOver(error)) void queryClient.invalidateQueries({ queryKey: ACCESS_QUERY_KEY })
    },
  })

  return (write) => {
    const isSaving = queryClient.isMutating({
      mutationKey,
      predicate: ({ state }) => (state.variables as AttendanceWrite).player.id === write.player.id,
    })
    if (!isSaving) mutate({ ...write, sender: email })
  }
}

function sendWrite(path: string, { player, change }: AttendanceWrite): Promise<AttendanceResponse> {
  if ("teamId" in change) {
    return apiWrite("POST", `${path}/queue/promote`, attendanceResponseSchema, { playerId: player.id, ...change })
  }
  const target = "answer" in change ? "me" : player.id
  return apiWrite("PUT", `${path}/attendance/${target}`, attendanceResponseSchema, change)
}

/** Each answer has the whole list, so one that was overtaken by a newer one would undo it. */
function storeAttendance(queryClient: QueryClient, slug: string, id: string, saved: AttendanceResponse): void {
  const { queryKey } = attendanceQuery(slug, id)
  const shown = queryClient.getQueryData(queryKey)
  const isOvertaken = shown !== undefined && Date.parse(shown.serverNow) > Date.parse(saved.serverNow)
  if (!isOvertaken) queryClient.setQueryData(queryKey, saved)
}

/** What the API answered to one person has their own answers, and is not for who signed in after them. */
function isStillSignedIn(queryClient: QueryClient, email: string): boolean {
  const access = queryClient.getQueryData(accessQuery.queryKey)
  return access?.status === "signed_in" && access.account.email === email
}

function refusalText(error: Error): string {
  if (isSessionOver(error)) return "Sua sessão acabou. Entre de novo."
  const limit = error instanceof ApiError ? error.details.limit : null
  const isGoalFull = codeOf(error) === "goalkeeper_limit_reached" && typeof limit === "number"
  return isGoalFull ? `Máximo de ${String(limit)} goleiros` : errorText(error)
}

function unchangedText(player: AttendancePlayer): string {
  return player.isMe ? "Sua presença não mudou." : `A presença de ${displayName(player)} não mudou.`
}
