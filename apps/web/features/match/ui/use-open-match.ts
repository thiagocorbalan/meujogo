import { useEffect, useState, useSyncExternalStore } from "react"
import type { Session } from "@meujogo/shared"
import { useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query"
import { useClockJump } from "../../../lib/device-clock"
import { useSessionLive } from "../../live/use-session-live"
import { attendanceQuery } from "../../sessions/attendance-queries"
import { sessionQuery, type TimedSession } from "../../sessions/session-queries"
import { buildMatchView, type ServerState } from "../application/build-match-view"
import { eventIdOf } from "../application/command-ids"
import type { MatchCommands } from "../application/create-match-commands"
import type { InSession, MatchCapabilities, ReceivedMatch } from "../application/match-gateway"
import { keptCommands } from "./kept-commands"
import { matchQuery, type MatchPlace } from "./match-queries"
import { nightSquadOf } from "./night-squad"

export type OpenMatchView<Capabilities extends MatchCapabilities = MatchCapabilities> = {
  /** The match with what was given and has no answer yet. */
  match: ReceivedMatch
  /** The match as the server last gave it. */
  confirmed: ReceivedMatch
  /** Whether that was since the screen opened. */
  isRead: boolean
  /** Missing until the session is read. */
  assistsEnabled: boolean | undefined
  /** Who can come in. Missing until it is read. */
  squad?: ServerState["squad"]
  /** Missing until the session is read. */
  sessionStatus: Session["status"] | undefined
  capabilities: Capabilities
  submit: MatchCommands["submit"]
  /** Of the events that did not get to the server yet. */
  unsentIds?: ReadonlySet<string | null>
}

/** The session of the match, read on its own. */
export type OpenNight = Pick<UseQueryResult<TimedSession | null>, "data" | "error" | "refetch">

/**
 * The match of the screen, `null` when there is none, and the only entry for its commands. Both are read by the same
 * component: a command leaves the list as its answer is stored, and apart one of them would be drawn before the other.
 */
export function useOpenMatch(place: MatchPlace, accountId: string, isOperator: boolean) {
  const queryClient = useQueryClient()
  const [commands] = useState(() => keptCommands(queryClient, place, accountId))
  const pending = useSyncExternalStore(commands.subscribe, commands.getPending, commands.getPending)
  const { unsent } = useSyncExternalStore(commands.subscribe, commands.getOutbox, commands.getOutbox)
  const queueStatus = useSyncExternalStore(commands.subscribe, commands.getQueueStatus, commands.getQueueStatus)
  const [kept] = useState(() => queryClient.getQueryData(matchQuery(place).queryKey))
  const { data: match, error, isFetchedAfterMount, refetch } = useQuery(matchQuery(place))
  const night = useQuery(sessionQuery(place.slug, place.sessionId))
  const assistsEnabled = night.data?.config.assistsEnabled
  // Before anybody is changed, because the connection may be gone by then.
  const canChange = isOperator && match?.status === "in_progress"
  const { data: attendance } = useQuery({ ...attendanceQuery(place.slug, place.sessionId), enabled: canChange })
  const squad = nightSquadOf(night.data, attendance)
  const live = useSessionLive(place.slug, place.sessionId, { onReconnected: () => void commands.sendPending() })

  useClockJump(() => void refetch())

  // What was given before the app was closed is on the score again, and goes on its way.
  useEffect(() => void commands.sendPending(), [commands])

  function viewOf(server: ServerState): OpenMatchView<InSession> {
    return {
      match: buildMatchView(server, pending),
      confirmed: server.match,
      isRead: isFetchedAfterMount,
      assistsEnabled,
      squad,
      sessionStatus: night.data?.status,
      capabilities: commands.capabilities,
      submit: commands.submit,
      unsentIds: new Set(unsent.map(({ command }) => eventIdOf(command))),
    }
  }

  function reload(): void {
    void refetch()
    void commands.sendPending()
  }

  // Without what is on the device, the score could be wrong.
  const isReading = match && queueStatus !== "ready"
  return {
    view: isReading ? undefined : match && viewOf({ match, assistsEnabled, squad }),
    /** Whether the API gave the match since the screen opened. For `isRead`, a read that failed is enough. */
    isAnswered: match !== undefined && match !== kept,
    night,
    live,
    hasFailed: isReading ? queueStatus === "failed" : error !== null,
    reload,
  }
}
