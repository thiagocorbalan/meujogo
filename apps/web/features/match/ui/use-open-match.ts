import { useState, useSyncExternalStore } from "react"
import { useQuery, useQueryClient, type QueryClient, type UseQueryResult } from "@tanstack/react-query"
import { deviceNow } from "../../sessions/server-clock"
import { refreshAfterRefusal, sessionQuery, type TimedSession } from "../../sessions/session-queries"
import { buildMatchView, isInMatch, type ServerState } from "../application/build-match-view"
import { createMatchCommands, type CommandsSnapshot, type MatchCommands } from "../application/create-match-commands"
import { GatewayUnavailable, type ReceivedMatch } from "../application/match-gateway"
import { toAppError } from "./match-errors"
import { matchGateway, matchQuery, storeMatch, type MatchPlace } from "./match-queries"

export type OpenMatchView = {
  /** The match with what was given and has no answer yet. */
  match: ReceivedMatch
  assistsEnabled: boolean
  failure: Error | null
  submit: MatchCommands["submit"]
}

/** The session of the match, read on its own. */
export type OpenNight = Pick<UseQueryResult<TimedSession | null>, "data" | "error" | "refetch">

/**
 * The match of the screen, `null` when there is none, and the only entry for its commands. Both are read by the same
 * component: a command leaves the list as its answer is stored, and apart one of them would be drawn before the other.
 */
export function useOpenMatch(place: MatchPlace, email: string) {
  const queryClient = useQueryClient()
  const [commands] = useState(() => commandsOf(queryClient, place, email))
  const snapshot = useSyncExternalStore(commands.subscribe, commands.getSnapshot, commands.getSnapshot)
  const { data: match, error, refetch } = useQuery(matchQuery(place))
  const night = useQuery(sessionQuery(place.slug, place.sessionId))
  const assistsEnabled = night.data?.config.assistsEnabled ?? false

  function viewOf(server: ServerState): OpenMatchView {
    const view = buildMatchView(server, snapshot.pending)
    return { match: view, assistsEnabled, failure: failureOf(snapshot, server), submit: commands.submit }
  }

  return { view: match && viewOf({ match, assistsEnabled }), night, error, reload: () => void refetch() }
}

function commandsOf(queryClient: QueryClient, place: MatchPlace, email: string): MatchCommands {
  const { slug, sessionId } = place
  return createMatchCommands({
    gateway: matchGateway(queryClient, place, email),
    now: deviceNow,
    newId: () => crypto.randomUUID(),
    readServer: () => {
      const match = queryClient.getQueryData(matchQuery(place).queryKey)
      const session = queryClient.getQueryData(sessionQuery(slug, sessionId).queryKey)
      return match ? { match, assistsEnabled: session?.config.assistsEnabled ?? false } : null
    },
    storeMatch: (match) => storeMatch(queryClient, place, match, email),
    onFailure: (error) => refreshAfterRefusal(queryClient, slug, toAppError(error)),
  })
}

/** The answer can get lost after the API did what was asked, and then there is nothing to tell. */
function failureOf({ failure }: CommandsSnapshot, server: ServerState): Error | null {
  if (!failure) return null
  const hasWorked = failure.error instanceof GatewayUnavailable && isInMatch(server, failure)
  return hasWorked ? null : toAppError(failure.error)
}
