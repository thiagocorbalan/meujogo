import { useState, useSyncExternalStore } from "react"
import { useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query"
import { sessionQuery, type TimedSession } from "../../sessions/session-queries"
import { buildMatchView, isInMatch, type ServerState } from "../application/build-match-view"
import type { FailedCommand } from "../application/command-store"
import type { MatchCommands } from "../application/create-match-commands"
import { GatewayUnavailable, type ReceivedMatch } from "../application/match-gateway"
import { keptCommands } from "./kept-commands"
import { toAppError } from "./match-errors"
import { matchQuery, type MatchPlace } from "./match-queries"
import { failureText } from "./match-texts"

export type CommandFailure = {
  key: string
  /** What did not go into the match. */
  text: string
  error: Error
  dismiss: () => void
}

export type OpenMatchView = {
  /** The match with what was given and has no answer yet. */
  match: ReceivedMatch
  /** Missing until the session is read. */
  assistsEnabled: boolean | undefined
  failures: readonly CommandFailure[]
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
  const [commands] = useState(() => keptCommands(queryClient, place, email))
  const snapshot = useSyncExternalStore(commands.subscribe, commands.getSnapshot, commands.getSnapshot)
  const { data: match, error, refetch } = useQuery(matchQuery(place))
  const night = useQuery(sessionQuery(place.slug, place.sessionId))
  const assistsEnabled = night.data?.config.assistsEnabled

  function viewOf(server: ServerState): OpenMatchView {
    const failures = snapshot.failures
      .filter((failure) => !hasWorked(failure, server))
      .map((failure) => ({
        key: `${failure.clientEventId} ${String(failure.momentMs)}`,
        text: failureText(server.match, failure.command),
        error: toAppError(failure.error),
        dismiss: () => commands.dismiss(failure),
      }))
    return { match: buildMatchView(server, snapshot.pending), assistsEnabled, failures, submit: commands.submit }
  }

  return { view: match && viewOf({ match, assistsEnabled }), night, error, reload: () => void refetch() }
}

/** The answer can get lost after the API did what was asked, and then there is nothing to tell. */
function hasWorked(failure: FailedCommand, server: ServerState): boolean {
  return failure.error instanceof GatewayUnavailable && isInMatch(server, failure)
}
