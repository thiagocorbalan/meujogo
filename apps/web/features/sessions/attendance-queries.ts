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
  type Query,
  type QueryClient,
} from "@tanstack/react-query"
import { apiGet, apiWrite, codeOf, errorText, isSessionOver, ApiError } from "../../lib/api-client"
import { AccountChangedError } from "../../lib/account-errors"
import { ACCESS_QUERY_KEY, apiQueryDefaults } from "../../lib/query-client"
import { confirmAccount, isAnotherSignedIn, isStillSignedIn, signedInAccount } from "../access/access-query"
import { isNotFound } from "../group-shell/group-queries"
import { displayName } from "../players/player-names"
import { refreshPlayers } from "../players/player-queries"
import { expectedStatus, type AttendanceChange } from "./attendance-choices"
import { attendanceKey, nextMatchKey, refreshAfterRefusal, sessionPathOf, sessionQuery } from "./session-queries"

export type AttendanceWrite = { player: AttendancePlayer; change: AttendanceChange }

/** With the account that asked, because a write on its way takes the options of the last render, of any account. */
type SignedWrite = AttendanceWrite & { sender: string }

/** Apart from the key of the sessions, because marking somebody does not hold what is done with the game. */
const writesKey = (slug: string, id: string) => ["groups", slug, "attendance-writes", id] as const

/** As the API gave it, until it refuses to give it again. */
export type AttendanceList = AttendanceResponse & {
  /** From then on it only names who already came in, and nobody else is offered. */
  isRefused?: true
}

export function attendanceQuery(slug: string, id: string) {
  return queryOptions({
    queryKey: attendanceKey(slug, id),
    queryFn: async ({ client }): Promise<AttendanceList> => {
      const list = listIn(client, slug, id)
      try {
        const account = signedInAccount(client)
        // What the API gives to somebody else does not give it back.
        if (list?.state.data?.isRefused && account) await confirmAccount(client, account.id, null)
        return await apiGet(`${sessionPathOf(slug, id)}/attendance`, attendanceResponseSchema)
      } catch (error) {
        if (isNotFound(error)) void client.invalidateQueries({ queryKey: sessionQuery(slug, id).queryKey })
        if (isRefusal(error)) refuseList(list, error)
        throw error
      }
    },
    ...apiQueryDefaults,
    // The others answer all the time.
    staleTime: 0,
  })
}

function listIn(client: QueryClient, slug: string, id: string): Query<AttendanceList> | undefined {
  return client.getQueryCache().find<AttendanceList>({ queryKey: attendanceKey(slug, id), exact: true })
}

/** The list is not for who asked. */
export function isRefusal(error: unknown): error is Error {
  return error instanceof AccountChangedError || (error instanceof ApiError && [401, 403, 404].includes(error.status))
}

/** Also without a list on this page, because the device can have one. */
function refuseList(list: Query<AttendanceList> | undefined, error: Error): void {
  const data = list?.state.data
  list?.setState({ data: data && { ...data, isRefused: true }, error, status: "error" })
}

/** Before the list is read for `accountId`, who loses the one on this page when the session is no longer theirs. */
export function confirmReader(client: QueryClient, { slug, sessionId }: { slug: string; sessionId: string }, accountId: string, unsaved: string): Promise<void> {
  return confirmAccount(client, accountId, unsaved, async () => {
    // Canceling would stop what the next account is reading.
    if (!isStillSignedIn(client, accountId)) return
    const list = listIn(client, slug, sessionId)
    await list?.cancel({ revert: true })
    refuseList(list, new AccountChangedError(null))
  })
}

/** The list as the API gave it, with each change that `accountId` has still on its way already on the row of its player. */
export function useAttendance(slug: string, session: Session, accountId: string) {
  const { data, dataUpdatedAt, error, refetch } = useQuery(attendanceQuery(slug, session.id))
  const writes = useMutationState({
    filters: {
      mutationKey: writesKey(slug, session.id),
      status: "pending",
      predicate: ({ state }) => (state.variables as SignedWrite).sender === accountId,
    },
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
export function useSaveAttendance(slug: string, id: string, accountId: string): (write: AttendanceWrite) => void {
  const queryClient = useQueryClient()
  const mutationKey = writesKey(slug, id)
  const { mutate } = useMutation({
    mutationKey,
    mutationFn: async (write: SignedWrite) => {
      await confirmAccount(queryClient, write.sender, "A presença não mudou.")
      return sendWrite(sessionPathOf(slug, id), write)
    },
    networkMode: "always",
    onSuccess: async (saved, { sender, player, change }) => {
      // Canceling would stop what the next account is reading.
      if (!isStillSignedIn(queryClient, sender)) return
      await queryClient.cancelQueries({ queryKey: attendanceQuery(slug, id).queryKey })
      if (!isStillSignedIn(queryClient, sender)) return
      storeAttendance(queryClient, slug, id, saved)
      const isPlaying = queryClient.getQueryData(sessionQuery(slug, id).queryKey)?.status === "in_progress"
      const isQueued = saved.players.some(({ id: savedId, status }) => savedId === player.id && status === "queued")
      if (isPlaying && isQueued && "status" in change && change.status === "confirmed") {
        toast.success(`${displayName(player)} chegou e foi para o fim da fila.`)
      }
      // An injury, and the end of one, also change the player.
      refreshPlayers(queryClient, slug)
      refreshTeams(queryClient, slug, id)
    },
    onError: (error, { player, sender }) => {
      if (error instanceof AccountChangedError || isAnotherSignedIn(queryClient, sender)) return
      const description = isStillSignedIn(queryClient, sender) ? unchangedText(player) : undefined
      toast.error(refusalText(error), { description })
      refreshAfterRefusal(queryClient, slug, error)
      if (isSessionOver(error)) void queryClient.invalidateQueries({ queryKey: ACCESS_QUERY_KEY })
    },
  })

  return (write) => {
    const isSaving = queryClient.isMutating({
      mutationKey,
      predicate: ({ state }) => {
        const { player, sender } = state.variables as SignedWrite
        return player.id === write.player.id && sender === accountId
      },
    })
    if (!isSaving) mutate({ ...write, sender: accountId })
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

/** Once the teams are drawn, the attendance also changes who is in them. */
function refreshTeams(queryClient: QueryClient, slug: string, id: string): void {
  const { queryKey } = sessionQuery(slug, id)
  if (queryClient.getQueryData(queryKey)?.status === "preparing") return
  void queryClient.invalidateQueries({ queryKey })
  void queryClient.invalidateQueries({ queryKey: nextMatchKey(slug, id) })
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
