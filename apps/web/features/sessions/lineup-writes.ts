import { useEffect, useRef, useState } from "react"
import type {
  AttendancePlayer,
  ChangeGoalkeeperRequest,
  NextMatch,
  Session,
  SubstituteBetweenMatchesRequest,
} from "@meujogo/shared"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { MAYBE_SAVED } from "../../lib/account-errors"
import { apiWrite, mayHaveBeenWritten } from "../../lib/api-client"
import { useDoubt } from "../../lib/use-doubt"
import { confirmAccount } from "../access/access-query"
import { refreshPlayers } from "../players/player-queries"
import { attendanceQuery } from "./attendance-queries"
import { nextGoalsQuery } from "./next-match-queries"
import type { Pair } from "./next-match-view"
import {
  nextMatchKey,
  refreshAfterRefusal,
  sessionPathOf,
  sessionQuery,
  sessionsKey,
  storeSession,
  timedSessionSchema,
  type TimedSession,
} from "./session-queries"
import { goalKeyOf } from "./setup-draft"

/** For the two teams about to play. */
export type NextGoalkeeperRequest = Omit<ChangeGoalkeeperRequest, "clientEventId" | "match" | "nextMatch"> & {
  readonly nextMatch: Pair
}

type LineupWrite<Input> = {
  /** For the notice that another account signed in. */
  unsaved: string
  send: (input: Input) => Promise<TimedSession>
  /** Reads whether what is saved already is as it was asked. */
  isSaved: (input: Input) => Promise<boolean>
}

/** Ends once the match to come is read again. A try without an answer is looked for before it is sent another time. */
function useLineupWrite<Input>(slug: string, id: string, email: string, { unsaved, send, isSaved }: LineupWrite<Input>) {
  const queryClient = useQueryClient()
  const { isInDoubt, noteTry } = useDoubt()
  const [tried, setTried] = useState<Input | null>(null)
  const writing = useMutation({
    mutationKey: sessionsKey(slug),
    mutationFn: async (input: Input) => {
      const confirm = () => confirmAccount(queryClient, email, isInDoubt ? MAYBE_SAVED : unsaved)
      await confirm()
      if (isInDoubt && JSON.stringify(input) === JSON.stringify(tried)) {
        if (await isSaved(input)) return
        await confirm()
      }
      // Not in `onSuccess`, which would have the account of the last render.
      await storeSession(queryClient, slug, await send(input), email)
      await queryClient.invalidateQueries({ queryKey: nextMatchKey(slug, id) })
    },
    networkMode: "always",
    onSuccess: () => {
      noteTry(null)
      // An injury also changes the player.
      refreshPlayers(queryClient, slug)
    },
    onError: (error, input) => {
      noteTry(error)
      if (mayHaveBeenWritten(error)) setTried(input)
      refreshAfterRefusal(queryClient, slug, error)
    },
  })
  /** `lost` got no answer, and may have been saved. */
  return { ...writing, lost: isInDoubt && !writing.isPending ? tried : null }
}

export function useSubstituteBetweenMatches(slug: string, id: string, email: string) {
  const queryClient = useQueryClient()
  return useLineupWrite(slug, id, email, {
    unsaved: "Ninguém foi substituído.",
    send: (request: SubstituteBetweenMatchesRequest) =>
      apiWrite("POST", `${sessionPathOf(slug, id)}/substitutions`, timedSessionSchema, request),
    isSaved: async (request) => {
      const [session, attendance] = await Promise.all([
        queryClient.fetchQuery({ ...sessionQuery(slug, id), staleTime: 0 }),
        queryClient.fetchQuery(attendanceQuery(slug, id)),
      ])
      return session !== null && isSubstituted(session, attendance.players, request)
    },
  })
}

export function useChangeNextGoalkeeper(slug: string, id: string, email: string) {
  const queryClient = useQueryClient()
  /** The API knows a repeated request by its identity. */
  const eventIds = useRef(new Map<string, string>())
  return useLineupWrite(slug, id, email, {
    unsaved: "O goleiro não mudou.",
    send: async (request: NextGoalkeeperRequest) => {
      const key = JSON.stringify(request)
      const clientEventId = eventIds.current.get(key) ?? crypto.randomUUID()
      eventIds.current.set(key, clientEventId)
      const body: ChangeGoalkeeperRequest = { clientEventId, ...request }
      const session = await apiWrite("POST", `${sessionPathOf(slug, id)}/goalkeeper-changes`, timedSessionSchema, body)
      // The same change can be asked for again later on, and is another one.
      eventIds.current.delete(key)
      return session
    },
    isSaved: async (request) => {
      const { goals } = await queryClient.fetchQuery(nextGoalsQuery(slug, id, request.nextMatch))
      return isInGoal(goals, request)
    },
  })
}

export function isSubstituted(
  { teams }: Pick<Session, "teams">,
  players: readonly Pick<AttendancePlayer, "id" | "status">[],
  { teamId, outPlayerId, inPlayerId }: SubstituteBetweenMatchesRequest
): boolean {
  if (inPlayerId === undefined) return players.some(({ id, status }) => id === outPlayerId && status === "injured")
  const team = teams.find(({ id }) => id === teamId)
  const isInTeam = (playerId: string) => team?.players.some(({ id }) => id === playerId) ?? false
  return isInTeam(inPlayerId) && !isInTeam(outPlayerId)
}

export function isInGoal(
  goals: NextMatch["goals"] | undefined,
  { slot, inPlayerId }: Pick<NextGoalkeeperRequest, "slot" | "inPlayerId">
): boolean {
  const current = goals?.goalkeepers.find((goalkeeper) => goalKeyOf(goalkeeper.slot) === goalKeyOf(slot))
  return current?.player.id === inPlayerId
}

/** Calls once for a try without an answer that turns out to have worked. */
export function useLanded(hasLanded: boolean, onLanded: () => void): void {
  const latest = useRef(onLanded)
  useEffect(() => {
    latest.current = onLanded
  })
  useEffect(() => {
    if (hasLanded) latest.current()
  }, [hasLanded])
}
