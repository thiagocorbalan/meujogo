import { buildMatchView, changeOf, type PendingCommand, type ServerState } from "./build-match-view"
import { commandOf, type MatchIntent } from "./command-of"
import {
  CommandRefused,
  GatewayUnavailable,
  type GatewayCommand,
  type MatchGateway,
  type ReceivedMatch,
} from "./match-gateway"
import { stateOf } from "./match-state"
import { serverTimeAt } from "./server-clock"

/** How long a second tap on who just scored is taken as the same one. */
export const REPEATED_TAP_MS = 1800

export type MatchCommandsOptions = {
  gateway: MatchGateway
  /** The clock of the device, in milliseconds. Only differences are used. */
  now: () => number
  newId: () => string
  /** `null` while there is no match to change. */
  readServer: () => ServerState | null
  storeMatch: (match: ReceivedMatch) => Promise<void>
  /** What is on the screen may be old by then. */
  onFailure: (error: unknown) => void
}

export type FailedCommand = PendingCommand & { readonly error: unknown }

export type CommandsSnapshot = {
  /** Given and without an answer yet, in order. */
  readonly pending: readonly PendingCommand[]
  /** The last command, when it did not work. The end of the match is told only to who asked for it. */
  readonly failure: FailedCommand | null
}

export type Settlement =
  | { readonly isDone: true; readonly match: ReceivedMatch | null }
  | { readonly isDone: false; readonly error: unknown }

export type Submission =
  | { readonly status: "sent"; readonly command: GatewayCommand; readonly settled: Promise<Settlement> }
  /** Repeated, or already so in the match. */
  | { readonly status: "ignored" }
  | { readonly status: "refused" }

export type MatchCommands = {
  /** The only way in for whatever changes the match. */
  submit: (intent: MatchIntent) => Submission
  getSnapshot: () => CommandsSnapshot
  subscribe: (onChange: () => void) => () => void
}

type QueuedCommand = PendingCommand & { readonly intent: MatchIntent; readonly momentMs: number }

const IGNORED: Submission = { status: "ignored" }

/** Shows each command at once, and sends one at a time, in the order they were given. */
export function createMatchCommands(options: MatchCommandsOptions): MatchCommands {
  const { gateway, now, readServer, storeMatch, onFailure } = options
  const store = createCommandStore()
  const ids = createCommandIds(options.newId)
  const lastGoals = new Map<string, number>()
  /** Never sent, because what they were about did not work. */
  const dropped = new Map<PendingCommand, unknown>()
  let lastDelivery: Promise<unknown> = Promise.resolve()

  function submit(intent: MatchIntent): Submission {
    const server = readServer()
    const momentMs = now()
    if (!server || isRepeatedTap(intent, momentMs) || isClockChanging(intent)) return IGNORED

    const shown = buildMatchView(server, store.getSnapshot().pending)
    const command = commandOf(intent, { match: shown, momentMs, clientEventId: ids.next(intent, shown) })
    if (!command) return IGNORED
    const queued = { intent, momentMs, command, givenAtMs: serverTimeAt(shown, momentMs) }
    const state = stateOf(shown, server.assistsEnabled)
    const change = changeOf(state, queued, shown)
    if (!change.accepted) {
      fail(queued, new CommandRefused(change.refusal))
      return { status: "refused" }
    }
    if (change.state === state && command.type !== "finish") return IGNORED

    if (isTappedGoal(intent)) lastGoals.set(intent.playerId, momentMs)
    return { status: "sent", command, settled: enqueue(queued) }
  }

  function isRepeatedTap(intent: MatchIntent, momentMs: number): boolean {
    if (!isTappedGoal(intent)) return false
    const lastMs = lastGoals.get(intent.playerId)
    return lastMs !== undefined && momentMs - lastMs <= REPEATED_TAP_MS
  }

  /** The second tap of a double one would undo the first. */
  function isClockChanging(intent: MatchIntent): boolean {
    return isOfClock(intent) && store.getSnapshot().pending.some(({ command }) => isOfClock(command))
  }

  function enqueue(queued: QueuedCommand): Promise<Settlement> {
    store.add(queued)
    const settled = lastDelivery.then(() => deliver(queued))
    lastDelivery = settled
    return settled
  }

  async function deliver(queued: QueuedCommand): Promise<Settlement> {
    if (dropped.has(queued)) return { isDone: false, error: dropped.get(queued) }
    try {
      const match = await send(queued)
      if (match) await storeMatch(match)
      ids.settle(queued.intent)
      store.remove([queued])
      return { isDone: true, match }
    } catch (error) {
      if (error instanceof GatewayUnavailable) ids.keep(queued.intent, queued.command)
      fail(queued, error)
      return { isDone: false, error }
    }
  }

  async function send(queued: QueuedCommand): Promise<ReceivedMatch | null> {
    const { intent } = queued
    if (!isOfClock(intent)) return answerTo(queued.command)
    // The clock of the browser can stop while the phone sleeps, and the match on the screen is then in the past.
    const match = await gateway.load()
    if (!match) throw new CommandRefused("not_found")
    const command = commandOf(intent, { match, momentMs: queued.momentMs, clientEventId: idIn(queued.command) })
    return command ? answerTo(command) : match
  }

  async function answerTo(command: GatewayCommand): Promise<ReceivedMatch> {
    const result = await gateway.send(command)
    if (result.status === "rejected") throw new CommandRefused(result.code, result.message)
    return result.match
  }

  function fail(failed: PendingCommand, error: unknown): void {
    const dependents = store.getSnapshot().pending.filter((other) => other !== failed && dependsOn(other, failed))
    for (const dependent of dependents) dropped.set(dependent, error)
    store.remove([failed, ...dependents])
    if (failed.command.type !== "finish") store.setFailure({ ...failed, error })
    onFailure(error)
  }

  return { submit, getSnapshot: store.getSnapshot, subscribe: store.subscribe }
}

type TappedGoal = Extract<MatchIntent, { type: "goal" }>

function isTappedGoal(intent: MatchIntent): intent is TappedGoal {
  return intent.type === "goal" && !intent.isPenalty
}

function isOfClock({ type }: Pick<GatewayCommand, "type">): boolean {
  return type === "pause" || type === "resume"
}

/** Whoever ends the match agreed with everything that was on the screen. */
function dependsOn({ command }: PendingCommand, failed: PendingCommand): boolean {
  if (command.type === "finish") return true
  return command.type === "assist" && command.goalEventId === idIn(failed.command)
}

function idIn(command: GatewayCommand): string {
  return "clientEventId" in command ? command.clientEventId : ""
}

/**
 * One that got no answer may have been written. Asked again, it goes with the same identity, by which the
 * server tells it from a new one.
 */
function createCommandIds(newId: () => string) {
  const kept = new Map<string, string>()
  return {
    next(intent: MatchIntent, { events, pauses }: ReceivedMatch): string {
      const id = kept.get(keyOf(intent))
      const isTaken = events.some((event) => event.id === id) || pauses.some((pause) => pause.clientEventId === id)
      return id === undefined || isTaken ? newId() : id
    },
    keep: (intent: MatchIntent, command: GatewayCommand) => void kept.set(keyOf(intent), idIn(command)),
    settle: (intent: MatchIntent) => void kept.delete(keyOf(intent)),
  }
}

function keyOf(intent: MatchIntent): string {
  return JSON.stringify(intent)
}

function createCommandStore() {
  let snapshot: CommandsSnapshot = { pending: [], failure: null }
  const listeners = new Set<() => void>()

  function change(next: CommandsSnapshot): void {
    snapshot = next
    listeners.forEach((listener) => listener())
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(onChange: () => void): () => void {
      listeners.add(onChange)
      return () => void listeners.delete(onChange)
    },
    /** A new command takes the place of the failure of the last one. */
    add: (command: PendingCommand) => change({ pending: [...snapshot.pending, command], failure: null }),
    remove: (commands: readonly PendingCommand[]) =>
      change({ ...snapshot, pending: snapshot.pending.filter((one) => !commands.includes(one)) }),
    setFailure: (failure: FailedCommand) => change({ ...snapshot, failure }),
  }
}
