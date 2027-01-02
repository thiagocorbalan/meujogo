import type { QueryClient } from "@tanstack/react-query"
import { AccountChangedError } from "../../../lib/account-errors"
import { warnAccountChanged } from "../../../lib/account-notice"
import { deviceMoment } from "../../../lib/device-clock"
import { isStillSignedIn } from "../../access/access-query"
import type { Refusal, Unsent } from "../../access/device-account"
import { outboxesOf } from "../../connection/outboxes"
import { attendanceQuery } from "../../sessions/attendance-queries"
import { refreshAfterRefusal, sessionQuery } from "../../sessions/session-queries"
import { createDeviceCommandQueue, matchesWithCommands, refusedOnDevice } from "../adapters/device-command-queue"
import { hasStorage } from "../adapters/device-storage"
import { buildMatchView, type ServerState } from "../application/build-match-view"
import { EXPIRED } from "../application/command-sender"
import { createMatchCommands, type FailedCommand, type MatchCommands } from "../application/create-match-commands"
import { CommandRefused, GatewayUnavailable, type InSession, type ReceivedMatch } from "../application/match-gateway"
import type { RejectedCommand } from "../application/command-queue"
import type { Rejection } from "../application/refused-commands"
import { tellFailure } from "./failure-notice"
import { allKept, foundOf, keptOf } from "./kept-of"
import { toAppError } from "./match-errors"
import { matchGateway, matchQuery, rereadMatch, storeMatch, type MatchPlace } from "./match-queries"
import { UNFINISHED_TEXT } from "./match-texts"
import { nightSquadOf } from "./night-squad"
import { rejectionText, tellEmptied, tellExpired, tellNotKept, tellRejection, tellStop } from "./queue-notices"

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

/** Everybody that the match names, with who came in by what has no answer yet. */
export function peopleOf(queryClient: QueryClient, place: MatchPlace, accountId: string, server: ServerState): ReceivedMatch["people"] {
  const commands = foundOf<MatchCommands>(queryClient, { kind: KEY, place, accountId })
  return buildMatchView(server, commands?.getPending() ?? []).people
}

/**
 * Sends what the account left on this device in any match, whatever the screen that is open. `onRead` runs once the
 * device told in which matches there is something.
 */
export async function sendLeftCommands(queryClient: QueryClient, accountId: string, onRead?: () => Promise<unknown>): Promise<void> {
  const open = () => openLeft(queryClient, accountId)
  // With no answer from the device, there are still the matches that this page opened.
  await open().catch(open).then(onRead).catch(() => {})
  await Promise.all(allKept<MatchCommands>(queryClient, KEY, accountId).map((commands) => commands.sendPending()))
}

async function openLeft(queryClient: QueryClient, accountId: string): Promise<void> {
  const places = await matchesWithCommands(accountId, Date.now())
  if (!isStillSignedIn(queryClient, accountId)) return
  for (const { slug, sessionId, matchId } of places) keptCommands(queryClient, { slug, sessionId, matchId }, accountId)
}

/** Nothing of the account is sent from this page any more. */
export function closeCommands(queryClient: QueryClient, accountId: string): void {
  queryClient.removeQueries({ queryKey: [KEY, accountId] })
}

/** How long who is leaving waits for what they marked. */
const LEAVING_LIMIT_MS = 5_000

type Refused = { place: MatchPlace; accountId: string; one: RejectedCommand; error: CommandRefused }

/** Who wants to know what is refused from now on. */
const refusalListeners = new WeakMap<QueryClient, Set<(refused: Refused) => void>>()

/** Gathers what is refused to the account until it is stopped. */
function gatherRefusals(queryClient: QueryClient, accountId: string) {
  const gathered = new Map<string, Refused>()
  const listeners = refusalListeners.get(queryClient) ?? new Set()
  refusalListeners.set(queryClient, listeners)
  function note(refused: Refused): void {
    const id = `${refused.place.matchId} ${String(refused.one.key)}`
    if (refused.accountId === accountId && !gathered.has(id)) gathered.set(id, refused)
  }
  listeners.add(note)

  return {
    /** What was refused before, and is still on the device to be told. */
    async readDevice(): Promise<void> {
      const read = () => refusedOnDevice(accountId, Date.now())
      for (const { owner, one } of await read().catch(read)) note({ place: owner, accountId, one, error: new CommandRefused(one.code) })
    },
    stop(): Refusal[] {
      listeners.delete(note)
      const groups = new Map<string, Pick<Refused, "place" | "error"> & { ids: string[]; commands: RejectedCommand[] }>()
      for (const [id, { place, one, error }] of gathered) {
        const reason = `${place.matchId} ${one.code}`
        const group = groups.get(reason) ?? { place, error, ids: [], commands: [] }
        group.ids.push(id)
        group.commands.push(one)
        groups.set(reason, group)
      }
      return [...groups.values()].map(({ place, error, ids, commands }) => {
        const server = serverOf(queryClient, place)
        return { ids, text: rejectionText(server?.match ?? null, { error, commands }, server?.squad) }
      })
    },
  }
}

/** Tries to send what the account left, before it goes away. */
export async function sendBeforeLeaving(queryClient: QueryClient, accountId: string): Promise<Unsent> {
  const refusals = gatherRefusals(queryClient, accountId)
  let isKnown = !hasStorage()
  let timer: ReturnType<typeof setTimeout> | undefined
  const limit = new Promise<void>((resolve) => (timer = setTimeout(resolve, LEAVING_LIMIT_MS)))
  const reading = refusals.readDevice()
  const noteRead = () => reading.then(() => (isKnown = true))
  await Promise.race([Promise.allSettled([reading, sendLeftCommands(queryClient, accountId, noteRead)]), limit])
  clearTimeout(timer)
  const kept = allKept<MatchCommands>(queryClient, KEY, accountId)
  return {
    count: kept.reduce((sum, { getOutbox }) => sum + getOutbox().unsent.length, 0),
    isKnown: isKnown && kept.every(({ getQueueStatus }) => getQueueStatus() === "ready"),
    refusals: refusals.stop(),
  }
}

/** Of who is on the way out: over once they stay. */
const departures = new WeakMap<QueryClient, Promise<void>>()

/** What did not go in is not told while the person leaves: it stays on the device until the same account is back. */
export function holdNotices(queryClient: QueryClient): () => void {
  let stay = () => {}
  departures.set(queryClient, new Promise((resolve) => (stay = resolve)))
  // The browser can bring this page back after it was left, and somebody signs in on it.
  function release({ persisted }: PageTransitionEvent) {
    if (!persisted) return
    window.removeEventListener("pageshow", release)
    departures.delete(queryClient)
  }
  window.addEventListener("pageshow", release)
  return () => {
    window.removeEventListener("pageshow", release)
    departures.delete(queryClient)
    stay()
  }
}

/** The match as it was last read. */
function serverOf(queryClient: QueryClient, { slug, sessionId, matchId }: MatchPlace): ServerState | null {
  const match = queryClient.getQueryData(matchQuery({ slug, sessionId, matchId }).queryKey)
  const session = queryClient.getQueryData(sessionQuery(slug, sessionId).queryKey)
  const attendance = queryClient.getQueryData(attendanceQuery(slug, sessionId).queryKey)
  const squad = nightSquadOf(session, attendance)
  return match ? { match, assistsEnabled: session?.config.assistsEnabled, squad, gameStartsAt: session?.startsAt } : null
}

function commandsOf(queryClient: QueryClient, place: MatchPlace, accountId: string, isKept: () => boolean): MatchCommands<InSession> {
  const { slug, sessionId, matchId } = place
  const isOfAccount = () => isKept() && isStillSignedIn(queryClient, accountId)
  // Whoever is waiting to know why does not wait for a second try.
  const reread = () => rereadMatch(queryClient, place, { retry: false }).catch(() => null)

  const readServer = () => serverOf(queryClient, place)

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
    if (rejection.error.code === EXPIRED) return handleExpired(rejection)
    // The match may be gone by then, and the one on the screen still names who was in it.
    const before = readServer()
    if (!before || UNDO_REFUSALS.includes(rejection.error.code)) await reread()
    await departures.get(queryClient)
    if (!isOfAccount()) return false
    const server = readServer() ?? before
    tellRejection(server?.match ?? null, rejection, server?.squad)
    refreshAfterRefusal(queryClient, slug, toAppError(rejection.error))
    return true
  }

  async function handleExpired({ commands }: Rejection): Promise<boolean> {
    await departures.get(queryClient)
    if (!isOfAccount()) return false
    tellExpired(sessionId, commands)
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
    onRefused: (one, error) => refusalListeners.get(queryClient)?.forEach((tell) => tell({ place, accountId, one, error })),
    onStopped: (stop) => {
      const isOfAnother = toAppError(stop.error) instanceof AccountChangedError
      const isWritten = stop.error instanceof GatewayUnavailable && outboxesOf(queryClient).isShown(sessionId)
      if (!isWritten && (isOfAccount() || isOfAnother)) tellStop(matchId, stop)
    },
    onEmptied: (outcome) => (isOfAccount() ? tellEmptied(matchId, outcome) : undefined),
  })
}
