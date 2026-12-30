import type { QueryClient } from "@tanstack/react-query"
import { toast, toastFailure } from "@meujogo/ui/components/ui/sonner"
import { AccountChangedError } from "../../../lib/account-errors"
import { warnAccountChanged } from "../../../lib/account-notice"
import { deviceMoment } from "../../../lib/device-clock"
import { isStillSignedIn } from "../../access/access-query"
import { failureReason } from "../../courts/save-failure"
import { refreshAfterRefusal, sessionQuery } from "../../sessions/session-queries"
import type { FailedCommand } from "../application/command-store"
import { createMatchCommands, type MatchCommands } from "../application/create-match-commands"
import { toAppError } from "./match-errors"
import { matchGateway, matchQuery, storeMatch, type MatchPlace } from "./match-queries"
import { failureText, unsentText } from "./match-texts"

const KEY = "match-commands"

/**
 * The commands of a match outlive its screen, with what is on its way and the identity of what may have been written.
 * They stay among the queries because those are thrown away when another account signs in.
 */
export function keptCommands(queryClient: QueryClient, place: MatchPlace, email: string): MatchCommands {
  const queryKey = [KEY, email, place.slug, place.sessionId, place.matchId]
  const kept = queryClient.getQueryData<MatchCommands>(queryKey)
  if (kept) return kept
  const commands = commandsOf(queryClient, place, email)
  queryClient.setQueryDefaults([KEY], { gcTime: Infinity })
  queryClient.setQueryData(queryKey, commands)
  return commands
}

function commandsOf(queryClient: QueryClient, place: MatchPlace, email: string): MatchCommands {
  const { slug, sessionId } = place
  const readMatch = () => queryClient.getQueryData(matchQuery(place).queryKey)

  function handleFailure(failure: FailedCommand): void {
    const reason = toAppError(failure.error)
    if (reason instanceof AccountChangedError) return warnAccountChanged(unsentText(failure.command))
    refreshAfterRefusal(queryClient, slug, reason)
    const match = readMatch()
    if (failure.isAwaited() || !match || !isStillSignedIn(queryClient, email)) return
    toastFailure(failureText(match, failure, failureReason(reason)), { id: toastIdOf(failure) })
  }

  return createMatchCommands({
    gateway: matchGateway(queryClient, place, email),
    now: deviceMoment,
    newId: () => crypto.randomUUID(),
    readServer: () => {
      const match = readMatch()
      const session = queryClient.getQueryData(sessionQuery(slug, sessionId).queryKey)
      return match ? { match, assistsEnabled: session?.config.assistsEnabled } : null
    },
    storeMatch: (match) => storeMatch(queryClient, place, match, email),
    onFailure: handleFailure,
    onForgotten: (failure) => void toast.dismiss(toastIdOf(failure)),
  })
}

/** Another one each time, because a retry can fail with the same identity. */
function toastIdOf({ clientEventId, momentMs }: FailedCommand): string {
  return `${clientEventId} ${String(momentMs)}`
}
