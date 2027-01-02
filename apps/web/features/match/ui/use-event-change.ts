import { useEffect, useEffectEvent, useRef } from "react"
import { matchSchema, type Match } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { notifyManager, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { MAYBE_SAVED } from "../../../lib/account-errors"
import { ApiError, apiWriteAs, codeOf, mayHaveBeenWritten, type Sender } from "../../../lib/api-client"
import { received } from "../../../lib/device-clock"
import { confirmAccount, isStillSignedIn } from "../../access/access-query"
import { sessionsKey } from "../../sessions/session-keys"
import { isSavingSession, refreshAfterRefusal } from "../../sessions/session-queries"
import { matchPathOf } from "../adapters/http-match-gateway"
import { hasLanded, readsFirst, standingOf, subjectOf, type AskedChange, type EventChange } from "../application/event-change"
import type { ReceivedMatch } from "../application/match-gateway"
import { createRequestIds, type RequestIds } from "../application/request-ids"
import { keptOf } from "./kept-of"
import { REFUSAL_TEXTS } from "./match-errors"
import { addressOf, rereadMatch, storeMatch, type MatchPlace } from "./match-queries"
import { changedText, CHANGED_ELSEWHERE_TEXT, EARLIER_LANDED_TEXT, unchangedText } from "./match-texts"

type EventChangeOptions = {
  place: MatchPlace
  accountId: string
  /** As the server last gave it. */
  confirmed: ReceivedMatch
  onDone: () => void
}

/**
 * Sends what the admin changes, once, and tells it. It needs a connection, and does not wait among the commands.
 * What failed can be sent again.
 */
export function useEventChange({ place, accountId, confirmed, onDone }: EventChangeOptions) {
  const queryClient = useQueryClient()
  const ids = keptRequestIds(queryClient, place, accountId)
  // The sheet can be tapped between the answer and the render that closes it.
  const isFinished = useRef(false)
  const changing = useMutation({
    mutationKey: sessionsKey(place.slug),
    mutationFn: (asked: AskedChange) => sendChange(queryClient, { place, accountId }, asked),
    networkMode: "always",
    onSuccess: (_, asked) => finish(asked),
    onError: (error, { change, asked }) => {
      if (!mayHaveBeenWritten(error)) ids.forget(subjectOf(change), asked)
      return refreshAfterRefusal(queryClient, place.slug, error)
    },
  })
  const { error, variables } = changing

  function finish({ change }: AskedChange): void {
    isFinished.current = true
    ids.settle(subjectOf(change))
    if (!isStillSignedIn(queryClient, accountId)) return
    toast.success(changedText(confirmed, change))
    onDone()
  }

  const isWritten = error !== null && variables !== undefined && mayHaveBeenWritten(error) && hasLanded(confirmed, variables)
  const finishWritten = useEffectEvent(() => {
    if (variables) finish(variables)
  })
  useEffect(() => {
    if (isWritten) finishWritten()
  }, [isWritten])

  function submit(change: EventChange): void {
    if (isFinished.current || isSavingSession(queryClient, place.slug)) return
    const request = change.type === "correct" ? change.correction : change.type === "late" ? change.goal : "delete"
    changing.mutate({ change, asked: ids.next(subjectOf(change), request, confirmed) })
  }

  return { submit, error, isPending: changing.isPending, isDone: changing.isSuccess || isWritten, change: variables?.change }
}

function keptRequestIds(queryClient: QueryClient, place: MatchPlace, accountId: string): RequestIds {
  return keptOf(queryClient, { kind: "match-request-ids", place, accountId }, () => createRequestIds(() => crypto.randomUUID()))
}

async function sendChange(
  queryClient: QueryClient,
  { place, accountId }: Pick<EventChangeOptions, "place" | "accountId">,
  asking: AskedChange
): Promise<void> {
  const { change, asked } = asking
  const { isRepeated, earlierIds } = asked
  const unsaved = isRepeated || earlierIds.length > 0 ? MAYBE_SAVED : unchangedText(change)
  const confirm = () => confirmAccount(queryClient, accountId, unsaved)

  await confirm()
  if (readsFirst(asking)) {
    const standing = standingOf(await readMatch(queryClient, place), asking)
    if (standing === "landed") return
    if (standing === "earlier_landed") throw refusal(standing, EARLIER_LANDED_TEXT)
    if (standing === "changed_elsewhere") throw refusal(standing, CHANGED_ELSEWHERE_TEXT)
    await confirm()
  }
  await storeMatch(queryClient, place, received(await write(place, { accountId, confirm }, asking).catch(rethrowClearer(change))), accountId)
  // The screen gets it before the sheet closes, or the focus would go to a row that is about to leave.
  await new Promise<void>((resolve) => notifyManager.schedule(resolve))
}

async function readMatch(queryClient: QueryClient, place: MatchPlace): Promise<ReceivedMatch> {
  const match = await rereadMatch(queryClient, place)
  if (!match) throw refusal("not_found", REFUSAL_TEXTS.not_found)
  return match
}

function write(place: MatchPlace, sender: Sender, { change, asked: { id: clientEventId } }: AskedChange): Promise<Match> {
  const path = `${matchPathOf(addressOf(place))}/events`
  switch (change.type) {
    case "correct":
      return apiWriteAs(sender, "PATCH", `${path}/${change.event.id}`, matchSchema, { ...change.correction, clientEventId })
    case "delete":
      return apiWriteAs(sender, "DELETE", `${path}/${change.event.id}`, matchSchema)
    case "late":
      return apiWriteAs(sender, "POST", `${path}/late`, matchSchema, { ...change.goal, clientEventId })
  }
}

/** An assist that nobody touched here can only be refused when another device has just given one. */
function rethrowClearer(change: EventChange) {
  const isAssistUntouched = change.type === "correct" && !("assistPlayerId" in change.correction)
  return (error: unknown): never => {
    if (isAssistUntouched && codeOf(error) === "assist_not_allowed") throw refusal("changed_elsewhere", CHANGED_ELSEWHERE_TEXT)
    throw error
  }
}

/** With a code, as one of the API that wrote nothing. */
function refusal(code: string, message: string): ApiError {
  return new ApiError(409, code, message)
}
