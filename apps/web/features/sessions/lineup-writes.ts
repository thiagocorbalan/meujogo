import { useEffect, useEffectEvent, useState } from "react"
import type {
  AttendancePlayer,
  ChangeGoalkeeperRequest,
  NextMatch,
  Session,
  SubstituteBetweenMatchesRequest,
} from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { useMutation, useQueryClient, type MutateOptions } from "@tanstack/react-query"
import { MAYBE_SAVED } from "../../lib/account-errors"
import { apiWrite, mayHaveBeenWritten } from "../../lib/api-client"
import { useDoubt } from "../../lib/use-doubt"
import { confirmAccount, isStillSignedIn } from "../access/access-query"
import { refreshPlayers } from "../players/player-queries"
import { attendanceQuery } from "./attendance-queries"
import { nextGoalsQuery } from "./next-match-queries"
import { isSamePair, type Pair } from "./next-match-view"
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

type Asked<Request> = {
  request: Request
  /** Told once it is saved, even with the sheet that asked already gone. */
  doneText?: string
  /** Called after the answer, whatever it is. */
  onAnswer?: () => void
}

type Attempt<Request> = Asked<Request> & {
  /** The same in each try of the same request, until something is known about it. */
  id: string
}

type LineupWrite<Request> = {
  /** For the notice that another account signed in. */
  unsaved: string
  send: (request: Request, attemptId: string) => Promise<TimedSession>
  /** Reads whether what is saved already is as it was asked. */
  isSaved: (request: Request) => Promise<boolean>
}

/** Ends once the match to come is read again. A try without an answer is looked for before it is sent another time. */
function useLineupWrite<Request>(
  slug: string,
  id: string,
  email: string,
  { unsaved, send, isSaved }: LineupWrite<Request>
) {
  const queryClient = useQueryClient()
  const { isInDoubt, noteTry } = useDoubt()
  const [tried, setTried] = useState<Attempt<Request> | null>(null)
  const inDoubt = isInDoubt ? tried : null
  const { mutate, ...writing } = useMutation({
    mutationKey: sessionsKey(slug),
    mutationFn: async ({ request, id: attemptId }: Attempt<Request>) => {
      const confirm = () => confirmAccount(queryClient, email, inDoubt ? MAYBE_SAVED : unsaved)
      await confirm()
      if (attemptId === inDoubt?.id) {
        if (await isSaved(request)) return
        await confirm()
      }
      // Not in `onSuccess`, which would have the account of the last render.
      await storeSession(queryClient, slug, await send(request, attemptId), email)
      await queryClient.invalidateQueries({ queryKey: nextMatchKey(slug, id) })
    },
    networkMode: "always",
    // Here, and not with `mutate`, whose callbacks go away with the sheet.
    onSuccess: (_, { doneText }) => {
      noteTry(null)
      // An injury also changes the player.
      refreshPlayers(queryClient, slug)
      if (doneText && isStillSignedIn(queryClient, email)) toast.success(doneText)
    },
    onError: (error, attempt) => {
      noteTry(error)
      if (mayHaveBeenWritten(error)) setTried(attempt)
      refreshAfterRefusal(queryClient, slug, error)
    },
    onSettled: (_data, _error, { onAnswer }) => onAnswer?.(),
  })

  return {
    ...writing,
    write(asked: Asked<Request>, options?: MutateOptions<void, Error, Attempt<Request>>) {
      const isRepeated = inDoubt !== null && isSameRequest(inDoubt.request, asked.request)
      mutate({ ...asked, id: isRepeated ? inDoubt.id : crypto.randomUUID() }, options)
    },
    /** What got no answer, and may have been saved. It is not always the last one that was asked. */
    lost: writing.isPending ? null : inDoubt,
    isLastLost: inDoubt !== null && writing.variables?.id === inDoubt.id,
    /** For `lost` that turned out to be saved. */
    settleLost() {
      noteTry(null)
      if (writing.variables?.id === inDoubt?.id) writing.reset()
    },
  }
}

const isSameRequest = (one: unknown, other: unknown) => JSON.stringify(one) === JSON.stringify(other)

export type LineupWriting<Request> = ReturnType<typeof useLineupWrite<Request>>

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
  return useLineupWrite(slug, id, email, {
    unsaved: "O goleiro não mudou.",
    send: (request: NextGoalkeeperRequest, clientEventId) => {
      const body: ChangeGoalkeeperRequest = { clientEventId, ...request }
      return apiWrite("POST", `${sessionPathOf(slug, id)}/goalkeeper-changes`, timedSessionSchema, body)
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

/** The goals are the ones of `pair`, and the same slot is of other teams in another one. */
export function isInNextGoal(goals: NextMatch["goals"] | undefined, pair: Pair | null, request: NextGoalkeeperRequest): boolean {
  return isSamePair(pair, request.nextMatch) && isInGoal(goals, request)
}

function isInGoal(
  goals: NextMatch["goals"] | undefined,
  { slot, inPlayerId }: Pick<NextGoalkeeperRequest, "slot" | "inPlayerId">
): boolean {
  const current = goals?.goalkeepers.find((goalkeeper) => goalKeyOf(goalkeeper.slot) === goalKeyOf(slot))
  return current?.player.id === inPlayerId
}

/**
 * For a try without an answer that the game shows as saved: tells it in its own words, and ends the question unless
 * the person already went on to another one.
 */
export function useLanded<Request>(
  { lost, isLastLost, settleLost }: LineupWriting<Request>,
  isSaved: (request: Request) => boolean,
  onDone?: () => void
): void {
  const hasLanded = lost !== null && isSaved(lost.request)
  const settle = useEffectEvent(() => {
    if (lost?.doneText) toast.success(lost.doneText)
    if (isLastLost) onDone?.()
    settleLost()
  })
  useEffect(() => {
    if (hasLanded) settle()
  }, [hasLanded])
}
