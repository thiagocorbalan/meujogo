import type { QueryClient } from "@tanstack/react-query"
import { AccountChangedError } from "../../../lib/account-errors"
import { warnAccountChanged } from "../../../lib/account-notice"
import { deviceMoment } from "../../../lib/device-clock"
import { isStillSignedIn } from "../../access/access-query"
import { outboxesOf } from "../../connection/outboxes"
import { attendanceQuery } from "../../sessions/attendance-queries"
import { refreshAfterRefusal, sessionQuery } from "../../sessions/session-queries"
import { createDeviceCommandQueue, matchesWithCommands } from "../adapters/device-command-queue"
import type { ServerState } from "../application/build-match-view"
import { EXPIRED } from "../application/command-sender"
import { createMatchCommands, type FailedCommand, type MatchCommands } from "../application/create-match-commands"
import { CommandRefused, GatewayUnavailable, type InSession } from "../application/match-gateway"
import type { Rejection } from "../application/refused-commands"
import { tellFailure } from "./failure-notice"
import { allKept, keptOf } from "./kept-of"
import { toAppError } from "./match-errors"
import { matchGateway, matchQuery, rereadMatch, storeMatch, type MatchPlace } from "./match-queries"
import { UNFINISHED_TEXT } from "./match-texts"
import { nightSquadOf } from "./night-squad"
import { tellEmptied, tellNotKept, tellRejection, tellStop } from "./queue-notices"

const KEY = "match-commands"
/** Of an undo, when the match changed since the one on the screen: only the match of now says who did it. */
const UNDO_REFUSALS: readonly string[] = ["not_last_event", "place_taken"]

/** The commands of a match, with what is on its way. */
export function keptCommands(queryClient: QueryClient, place: MatchPlace, accountId: string): MatchCommands<InSession> {
  const outboxes = outboxesOf(queryClient)
  return keptOf(
    queryClient,
    { kind: KEY, place, accountId },
    (isKept) => {
      const commands = commandsOf(queryClient, place, accountId, isKept)
      commands.subscribe(() => {
        const { unsent, state } = commands.getOutbox()
        outboxes.set(place, { count: unsent.length, state })
      })
      return commands
    },
    (commands) => {
      commands.close()
      outboxes.remove(place)
    }
  )
}

/** Sends what the account left on this device in any match, whatever the screen that is open. */
export async function sendLeftCommands(queryClient: QueryClient, accountId: string): Promise<void> {
  const places = await matchesWithCommands(accountId, Date.now())
  if (!isStillSignedIn(queryClient, accountId)) return
  for (const { slug, sessionId, matchId } of places) keptCommands(queryClient, { slug, sessionId, matchId }, accountId)
  for (const commands of allKept<MatchCommands>(queryClient, KEY, accountId)) commands.sendPending()
}

/** How long who is leaving waits for what they marked. */
const LEAVING_LIMIT_MS = 5_000

/** Tries once to send what the account left, before it signs out. Tells how many did not go. */
export async function sendBeforeLeaving(queryClient: QueryClient, accountId: string): Promise<number> {
  await sendLeftCommands(queryClient, accountId)
  const left = await Promise.all(allKept<MatchCommands>(queryClient, KEY, accountId).map(unsentAfterTry))
  return left.reduce((sum, count) => sum + count, 0)
}

function unsentAfterTry({ getOutbox, getQueueStatus, subscribe }: MatchCommands): Promise<number> {
  const isOver = () => {
    const { unsent, state } = getOutbox()
    const status = getQueueStatus()
    return status === "failed" || (status === "ready" && (unsent.length === 0 || state === "held" || state === "signed_out"))
  }
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer)
      stop()
      resolve(getOutbox().unsent.length)
    }
    const timer = setTimeout(finish, LEAVING_LIMIT_MS)
    const stop = subscribe(() => (isOver() ? finish() : undefined))
    if (isOver()) finish()
  })
}

function commandsOf(queryClient: QueryClient, place: MatchPlace, accountId: string, isKept: () => boolean): MatchCommands<InSession> {
  const { slug, sessionId, matchId } = place
  const isOfAccount = () => isKept() && isStillSignedIn(queryClient, accountId)
  const readMatch = () => queryClient.getQueryData(matchQuery(place).queryKey)
  // Whoever is waiting to know why does not wait for a second try.
  const reread = () => rereadMatch(queryClient, place, { retry: false }).catch(() => null)

  function readServer(): ServerState | null {
    const match = readMatch()
    const session = queryClient.getQueryData(sessionQuery(slug, sessionId).queryKey)
    const attendance = queryClient.getQueryData(attendanceQuery(slug, sessionId).queryKey)
    const squad = nightSquadOf(session, attendance)
    return match ? { match, assistsEnabled: session?.config.assistsEnabled, squad } : null
  }

  async function handleFailure(failure: FailedCommand): Promise<void> {
    const reason = toAppError(failure.error)
    // Its session changed, and the one of now has nothing to do with the match.
    if (reason instanceof AccountChangedError) return warnAccountChanged(UNFINISHED_TEXT)
    if (!isOfAccount()) return
    if (failure.error instanceof CommandRefused && UNDO_REFUSALS.includes(failure.error.code)) await reread()
    const server = readServer()
    if (!server || !isOfAccount()) return
    tellFailure(server.match, failure, server.squad)
    refreshAfterRefusal(queryClient, slug, reason)
  }

  async function handleRejection(rejection: Rejection): Promise<boolean> {
    // The match may be gone by then, and the one on the screen still names who was in it.
    const before = readServer()
    if (!before || UNDO_REFUSALS.includes(rejection.error.code)) await reread()
    if (!isOfAccount()) return false
    const server = readServer() ?? before
    tellRejection(server?.match ?? null, rejection, server?.squad)
    if (rejection.error.code !== EXPIRED) refreshAfterRefusal(queryClient, slug, toAppError(rejection.error))
    return true
  }

  return createMatchCommands({
    gateway: matchGateway(queryClient, place, accountId),
    queue: createDeviceCommandQueue({ accountId, slug, sessionId, matchId }),
    now: deviceMoment,
    newId: () => crypto.randomUUID(),
    readServer,
    storeMatch: (match) => storeMatch(queryClient, place, match, accountId),
    reread,
    canSend: isOfAccount,
    onFailure: (failure) => void handleFailure(failure),
    onNotKept: () => (isOfAccount() ? tellNotKept() : undefined),
    onRejected: handleRejection,
    onStopped: (stop) => {
      const isOfAnother = toAppError(stop.error) instanceof AccountChangedError
      const isWritten = stop.error instanceof GatewayUnavailable && outboxesOf(queryClient).isShown(sessionId)
      if (!isWritten && (isOfAccount() || isOfAnother)) tellStop(matchId, stop)
    },
    onEmptied: (outcome) => (isOfAccount() ? tellEmptied(matchId, outcome) : undefined),
  })
}
