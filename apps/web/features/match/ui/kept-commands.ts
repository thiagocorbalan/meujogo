import type { QueryClient } from "@tanstack/react-query"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { deviceMoment } from "../../../lib/device-clock"
import { isStillSignedIn } from "../../access/access-query"
import { failureReason } from "../../courts/save-failure"
import { refreshAfterRefusal, sessionQuery } from "../../sessions/session-queries"
import type { FailedCommand } from "../application/command-store"
import { createMatchCommands, type MatchCommands } from "../application/create-match-commands"
import { toAppError } from "./match-errors"
import { matchGateway, matchQuery, storeMatch, type MatchPlace } from "./match-queries"
import { failureText } from "./match-texts"

const KEY = "match-commands"
/** Nobody asked for it on the screen that is open by then, so it takes longer to be noticed. */
const NOTICE_MS = 10_000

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

  function handleFailure({ command, error }: FailedCommand, isWatched: boolean): void {
    const reason = toAppError(error)
    refreshAfterRefusal(queryClient, slug, reason)
    const match = readMatch()
    if (isWatched || !match || !isStillSignedIn(queryClient, email)) return
    toast.error(`${failureText(match, command)} ${failureReason(reason)}`, { duration: NOTICE_MS })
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
  })
}
