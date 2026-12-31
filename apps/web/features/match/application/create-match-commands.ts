import { DOUBLE_TAP_MS } from "../../../lib/double-tap"
import { hasClockStopped, serverTimeAt, type DeviceMoment } from "../../../lib/server-clock"
import { changeOf, recordedMatch, type ServerState } from "./build-match-view"
import { createCommandDelivery, type CommandDeliveryOptions, type Settlement } from "./command-delivery"
import { createCommandIds } from "./command-ids"
import { commandOf, isEventIntent, isOfLineup, type MatchIntent } from "./command-of"
import { createCommandStore, type CommandsSnapshot, type CommandStore, type FailedCommand, type GivenCommand } from "./command-store"
import { CommandRefused, type GatewayCommand, type MatchCapabilities, type MatchGateway } from "./match-gateway"
import { stateOf } from "./match-state"

/** How long a second tap for the same player is taken as the same one. */
export const REPEATED_TAP_MS = 1800

export type MatchCommandsOptions<Capabilities extends MatchCapabilities = MatchCapabilities> = Pick<
  CommandDeliveryOptions,
  "storeMatch" | "onFailure"
> & {
  gateway: MatchGateway<Capabilities>
  /** Only differences are used. */
  now: () => DeviceMoment
  newId: () => string
  /** `null` while there is no match to change. */
  readServer: () => ServerState | null
  /** There is nothing to tell about it any more. */
  onForgotten: (failure: FailedCommand) => void
}

export type Submission =
  | { readonly status: "sent"; readonly command: GatewayCommand; readonly settled: Promise<Settlement> }
  /** Repeated, already so in the match, or before there is enough to know what it means. */
  | { readonly status: "ignored" }
  | { readonly status: "refused" }

/** Who tells by itself what came out of the command, while it is there. */
type Asker = Pick<GivenCommand, "isAwaited">

export type MatchCommands<Capabilities extends MatchCapabilities = MatchCapabilities> = {
  /** Of the gateway that takes them. */
  capabilities: Capabilities
  /** The only way in for whatever changes the match. */
  submit: (intent: MatchIntent, asker?: Asker) => Submission
  getSnapshot: () => CommandsSnapshot
  subscribe: CommandStore["subscribe"]
  /** For a failure that turned out to have worked. */
  forget: (failure: FailedCommand) => void
}

const NOBODY: Asker = { isAwaited: () => false }
const IGNORED: Submission = { status: "ignored" }

/** Shows each command at once, and lets through only what holds in the match of the screen. */
export function createMatchCommands<Capabilities extends MatchCapabilities>(
  options: MatchCommandsOptions<Capabilities>
): MatchCommands<Capabilities> {
  const { now, newId, readServer, onForgotten, ...delivering } = options
  const store = createCommandStore()
  const ids = createCommandIds(newId)
  const delivery = createCommandDelivery({ ...delivering, store, ids })
  const taps = createTapFilter()

  function submit(intent: MatchIntent, asker = NOBODY): Submission {
    const server = readServer()
    const moment = now()
    if (!server || !isKnown(intent, server) || taps.isRepeated(intent, moment.ms) || isClockChanging(intent)) return IGNORED

    const recorded = recordedMatch(server, store.getSnapshot().pending)
    const given = give(intent, { ...server, match: recorded }, moment, asker)
    if (!given) return IGNORED
    const state = stateOf(recorded, server.assistsEnabled, server.squad?.fieldPlayersPerTeam)
    const change = changeOf(state, given, recorded)
    const retried = store.failureOf(intent)
    if (retried) forget(retried)
    if (!change.accepted) {
      delivery.fail(given, new CommandRefused(change.refusal))
      return { status: "refused" }
    }
    if (change.state === state && given.command.type !== "finish") return IGNORED

    taps.remember(intent, moment.ms)
    if (intent.type === "undo") {
      ids.retire(intent.targetId)
      // The same player can be tapped right away for the event that should have been.
      const undone = recorded.events.find(({ id }) => id === intent.targetId)
      if (undone && !isOfLineup(undone)) taps.forget(undone)
    }
    return { status: "sent", command: given.command, settled: delivery.enqueue(given) }
  }

  function give(
    intent: MatchIntent,
    { match, squad }: ServerState,
    moment: DeviceMoment,
    { isAwaited }: Asker
  ): GivenCommand | null {
    const clientEventId = ids.next(intent, match)
    const command = commandOf(intent, { match, momentMs: moment.ms, clientEventId, squad })
    if (!command) return null
    return {
      intent,
      command,
      clientEventId,
      squad,
      isAwaited,
      momentMs: moment.ms,
      givenAtMs: serverTimeAt(match, moment.ms),
      needsNewClock: isOfClock(command) || (isTimed(intent) && hasClockStopped(match, moment)),
    }
  }

  function forget(failure: FailedCommand): void {
    store.forget(failure)
    onForgotten(failure)
  }

  /** Until the answer, nobody knows what the button of the clock would do. */
  function isClockChanging(intent: MatchIntent): boolean {
    return isOfClock(intent) && store.getSnapshot().pending.some(({ command }) => isOfClock(command))
  }

  const { capabilities } = options.gateway
  return { capabilities, submit, getSnapshot: store.getSnapshot, subscribe: store.subscribe, forget }
}

/** Without the rules of the session, nobody knows whether the goal has to ask for its assist. */
function isKnown(intent: MatchIntent, { assistsEnabled, squad }: ServerState): boolean {
  if (isOfLineup(intent)) return squad !== undefined
  return assistsEnabled !== undefined || !(isEventIntent(intent) || intent.type === "assist")
}

/** Recorded with the second in which it happened. */
function isTimed(intent: MatchIntent): boolean {
  return isEventIntent(intent) || isOfLineup(intent)
}

function isOfClock({ type }: Pick<GatewayCommand, "type">): boolean {
  return type === "pause" || type === "resume"
}

function createTapFilter() {
  const lastTaps = new Map<string, number>()
  return {
    isRepeated(intent: MatchIntent, momentMs: number): boolean {
      const lastMs = lastTaps.get(tapOf(intent))
      return lastMs !== undefined && momentMs - lastMs <= (isOfClock(intent) ? DOUBLE_TAP_MS : REPEATED_TAP_MS)
    },
    remember(intent: MatchIntent, momentMs: number): void {
      if (isTimed(intent) || isOfClock(intent)) lastTaps.set(tapOf(intent), momentMs)
    },
    forget: (intent: MatchIntent) => void lastTaps.delete(tapOf(intent)),
  }
}

/** A penalty is one, whatever came out of it, and so is the button of the clock, which pauses and resumes. */
function tapOf(intent: MatchIntent): string {
  if (isOfLineup(intent)) return JSON.stringify(intent)
  if (!isEventIntent(intent)) return isOfClock(intent) ? "clock" : intent.type
  const isPenalty = intent.type === "missed_penalty" || (intent.type === "goal" && intent.isPenalty)
  return `${isPenalty ? "penalty" : intent.type} ${intent.playerId}`
}
