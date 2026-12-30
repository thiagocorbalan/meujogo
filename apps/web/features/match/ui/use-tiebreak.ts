import { useState } from "react"
import { matchSchema, type TiebreakRequest } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { MAYBE_SAVED } from "../../../lib/account-errors"
import { ApiError, apiWrite, codeOf, errorText, mayHaveBeenWritten } from "../../../lib/api-client"
import { received } from "../../../lib/device-clock"
import { confirmAccount } from "../../access/access-query"
import { isSavingSession, refreshAfterRefusal, sessionsKey } from "../../sessions/session-queries"
import type { ReceivedMatch } from "../application/match-gateway"
import { matchPathOf, rereadMatch, storeMatch, type MatchPlace } from "./match-queries"
import { settledElsewhereText, unsettledText } from "./match-texts"

type TiebreakOptions = {
  place: MatchPlace
  email: string
  /** As the server last gave it. */
  match: ReceivedMatch
}

type Asked = {
  request: TiebreakRequest
  /** Of the end that was on the screen. */
  endedAt: string
  /** An earlier try got no answer. */
  mayBeSaved: boolean
}

const NO_LONGER_TIED = "not_awaiting_tiebreak"
const ANOTHER_END = "match_end_changed"

/** After a draw, who stays or the way back to the match. Only the server settles it, so nothing shows before it answers. */
export function useTiebreak({ place, email, match }: TiebreakOptions) {
  const queryClient = useQueryClient()
  const { endedAt } = match
  const [choice, setChoice] = useState<{ endedAt: string | null; teamId: string } | null>(null)
  // What was chosen for an end is of no use for another one.
  const teamId = choice?.endedAt === endedAt ? choice.teamId : null
  const settling = useMutation({
    mutationKey: sessionsKey(place.slug),
    mutationFn: (asked: Asked) => settle(queryClient, { place, email }, asked),
    networkMode: "always",
    onError: (error) => refreshAfterRefusal(queryClient, place.slug, error),
  })
  const isOfThisEnd = settling.variables?.endedAt === endedAt
  const error = isOfThisEnd || codeOf(settling.error) === ANOTHER_END ? settling.error : null

  function choose(chosenId: string): void {
    if (isSavingSession(queryClient, place.slug)) return
    settling.reset()
    setChoice({ endedAt, teamId: chosenId })
  }

  function send(request: TiebreakRequest, shownEnd: string): void {
    if (isSavingSession(queryClient, place.slug)) return
    const mayBeSaved = isOfThisEnd && settling.error !== null && mayHaveBeenWritten(settling.error)
    settling.mutate(
      { request, endedAt: shownEnd, mayBeSaved },
      {
        onError: (failure) => {
          if (codeOf(failure) !== NO_LONGER_TIED) return
          // The question goes away, and the reason would go with it.
          toast.error(errorText(failure))
          settling.reset()
        },
      }
    )
  }

  return {
    teamId,
    error,
    saving: settling.isPending ? settling.variables.request.action : null,
    choose,
    confirm() {
      if (teamId && endedAt) send({ action: "advance", teamId }, endedAt)
    },
    cancel() {
      if (endedAt) send({ action: "cancel", endedAt }, endedAt)
    },
  }
}

async function settle(
  queryClient: QueryClient,
  { place, email }: Omit<TiebreakOptions, "match">,
  { request, mayBeSaved }: Asked
): Promise<void> {
  const confirm = () => confirmAccount(queryClient, email, mayBeSaved ? MAYBE_SAVED : unsettledText(request))
  await confirm()
  try {
    const match = received(await apiWrite("POST", `${matchPathOf(place)}/tiebreak`, matchSchema, request))
    await storeMatch(queryClient, place, match, email)
  } catch (error) {
    if (codeOf(error) !== NO_LONGER_TIED && codeOf(error) !== ANOTHER_END) throw error
    await confirm()
    const now = await rereadMatch(queryClient, place).catch(() => null)
    const text = now && settledElsewhereText(now)
    throw text ? new ApiError(409, NO_LONGER_TIED, text) : error
  }
}
