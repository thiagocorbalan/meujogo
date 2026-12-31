import type { QueryClient } from "@tanstack/react-query"
import { AccountChangedError } from "../../../lib/account-errors"
import { warnAccountChanged } from "../../../lib/account-notice"
import { codeOf } from "../../../lib/api-client"
import { deviceMoment } from "../../../lib/device-clock"
import { isStillSignedIn } from "../../access/access-query"
import { attendanceQuery } from "../../sessions/attendance-queries"
import { refreshAfterRefusal, sessionQuery } from "../../sessions/session-queries"
import type { FailedCommand } from "../application/command-store"
import { createMatchCommands, type MatchCommands } from "../application/create-match-commands"
import type { InSession, ReceivedMatch } from "../application/match-gateway"
import { nightSquadOf } from "./night-squad"
import { dismissFailure, tellFailure } from "./failure-notice"
import { toAppError } from "./match-errors"
import { keptOf } from "./kept-of"
import { matchGateway, matchQuery, storeMatch, type MatchPlace } from "./match-queries"
import { unsentText } from "./match-texts"

const KEY = "match-commands"
/** Of an undo, when the match changed since the one on the screen. */
const UNDO_REFUSALS: readonly (string | null)[] = ["not_last_event", "place_taken"]

/** The commands of a match, with what is on its way and the identity of what may have been written. */
export function keptCommands(queryClient: QueryClient, place: MatchPlace, accountId: string): MatchCommands<InSession> {
  return keptOf(queryClient, { kind: KEY, place, accountId }, () => commandsOf(queryClient, place, accountId))
}

function commandsOf(queryClient: QueryClient, place: MatchPlace, accountId: string): MatchCommands<InSession> {
  const { slug, sessionId } = place
  const readMatch = () => queryClient.getQueryData(matchQuery(place).queryKey)

  function handleFailure(failure: FailedCommand): void {
    const reason = toAppError(failure.error)
    if (reason instanceof AccountChangedError) return warnAccountChanged(unsentText(failure.command))
    if (UNDO_REFUSALS.includes(codeOf(reason))) return void tellAfterReading(failure, reason)
    tell(failure, readMatch())
    refreshAfterRefusal(queryClient, slug, reason)
  }

  /** Only the match of now says who changed the event, or took the place. */
  async function tellAfterReading(failure: FailedCommand, reason: Error): Promise<void> {
    // Canceling would stop what the next account is reading.
    if (!isStillSignedIn(queryClient, accountId)) return
    const known = readMatch()
    const query = matchQuery(place)
    await queryClient.cancelQueries({ queryKey: query.queryKey })
    // Whoever is waiting to know why does not wait for a second try.
    await queryClient.fetchQuery({ ...query, staleTime: 0, retry: false }).catch(() => null)
    if (commands.getSnapshot().failures.includes(failure)) tell(failure, readMatch() ?? known)
    refreshAfterRefusal(queryClient, slug, reason)
  }

  function tell(failure: FailedCommand, match: ReceivedMatch | null | undefined): void {
    if (match && isStillSignedIn(queryClient, accountId)) tellFailure(match, failure)
  }

  const commands = createMatchCommands({
    gateway: matchGateway(queryClient, place, accountId),
    now: deviceMoment,
    newId: () => crypto.randomUUID(),
    readServer: () => {
      const match = readMatch()
      const session = queryClient.getQueryData(sessionQuery(slug, sessionId).queryKey)
      const attendance = queryClient.getQueryData(attendanceQuery(slug, sessionId).queryKey)
      const squad = nightSquadOf(session, attendance)
      return match ? { match, assistsEnabled: session?.config.assistsEnabled, squad } : null
    },
    storeMatch: (match) => storeMatch(queryClient, place, match, accountId),
    onFailure: handleFailure,
    onForgotten: dismissFailure,
  })
  return commands
}
