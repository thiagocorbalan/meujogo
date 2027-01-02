import { useState } from "react"
import { matchSchema, type TiebreakRequest } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { MAYBE_SAVED } from "../../../lib/account-errors"
import { ApiError, apiWriteAs, codeOf, errorText } from "../../../lib/api-client"
import { received } from "../../../lib/device-clock"
import { useDoubt } from "../../../lib/use-doubt"
import { confirmAccount } from "../../access/access-query"
import { sessionsKey } from "../../sessions/session-keys"
import { isSavingSession, refreshAfterRefusal } from "../../sessions/session-queries"
import { matchPathOf } from "../adapters/http-match-gateway"
import type { ReceivedMatch } from "../application/match-gateway"
import { addressOf, rereadMatch, storeMatch, type MatchPlace } from "./match-queries"
import { settledText, unsettledText } from "./match-texts"

type TiebreakOptions = {
  place: MatchPlace
  accountId: string
  /** As the server last gave it. */
  match: ReceivedMatch
}

const NO_LONGER_TIED = "not_awaiting_tiebreak"
const ANOTHER_END = "match_end_changed"

/** After a draw, who stays or the way back to the match. Only the server settles it, so nothing shows before it answers. */
export function useTiebreak({ place, accountId, match }: TiebreakOptions) {
  const queryClient = useQueryClient()
  const { endedAt } = match
  const [choice, setChoice] = useState<{ endedAt: string; teamId: string } | null>(null)
  // What was chosen for an end is of no use for another one.
  const chosen = choice?.endedAt === endedAt ? choice : null
  const { isInDoubt, noteTry } = useDoubt()
  const settling = useMutation({
    mutationKey: sessionsKey(place.slug),
    mutationFn: (request: TiebreakRequest) => settle(queryClient, { place, accountId, isInDoubt }, request),
    networkMode: "always",
    onSuccess: () => noteTry(null),
    onError: (error) => {
      noteTry(error)
      refreshAfterRefusal(queryClient, place.slug, error)
    },
  })
  const { variables: asked } = settling
  /** What took the place of the end that was asked about: another one or, when it is `null`, a match that goes on. */
  const [newEnd, setNewEnd] = useState<string | null>()
  if (codeOf(settling.error) === ANOTHER_END && newEnd === undefined && endedAt !== asked?.endedAt) setNewEnd(endedAt)
  const isOfThisEnd = endedAt === asked?.endedAt || endedAt === newEnd

  function choose(chosenId: string): void {
    if (!endedAt || isSavingSession(queryClient, place.slug)) return
    settling.reset()
    setNewEnd(undefined)
    setChoice({ endedAt, teamId: chosenId })
  }

  function send(request: TiebreakRequest): void {
    if (isSavingSession(queryClient, place.slug)) return
    setNewEnd(undefined)
    settling.mutate(request, {
      onError: (failure) => {
        if (codeOf(failure) !== NO_LONGER_TIED) return
        // The question goes away, and the reason would go with it.
        toast.error(errorText(failure))
        settling.reset()
      },
    })
  }

  return {
    teamId: chosen?.teamId ?? null,
    error: isOfThisEnd ? settling.error : null,
    saving: settling.isPending ? settling.variables.action : null,
    choose,
    confirm() {
      if (chosen) send({ action: "advance", ...chosen })
    },
    cancel() {
      if (endedAt) send({ action: "cancel", endedAt })
    },
  }
}

async function settle(
  queryClient: QueryClient,
  { place, accountId, isInDoubt }: Omit<TiebreakOptions, "match"> & { isInDoubt: boolean },
  request: TiebreakRequest
): Promise<void> {
  const confirm = () => confirmAccount(queryClient, accountId, isInDoubt ? MAYBE_SAVED : unsettledText(request))
  await confirm()
  try {
    const match = received(await apiWriteAs({ accountId, confirm }, "POST", `${matchPathOf(addressOf(place))}/tiebreak`, matchSchema, request))
    await storeMatch(queryClient, place, match, accountId)
  } catch (error) {
    if (codeOf(error) !== NO_LONGER_TIED && codeOf(error) !== ANOTHER_END) throw error
    await confirm()
    // Whoever is waiting to know why does not wait for a second try.
    const now = await rereadMatch(queryClient, place, { retry: false }).catch(() => null)
    const text = now && settledText(now, isInDoubt)
    throw text ? new ApiError(409, NO_LONGER_TIED, text) : error
  }
}
