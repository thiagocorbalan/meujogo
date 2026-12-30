import type { CommandIds } from "./command-ids"
import { idIn } from "./command-ids"
import { commandOf } from "./command-of"
import { keyOf, type CommandStore, type FailedCommand, type GivenCommand } from "./command-store"
import {
  AnswerLost,
  CommandRefused,
  GatewayUnavailable,
  type GatewayCommand,
  type MatchGateway,
  type ReceivedMatch,
} from "./match-gateway"

export type Settlement =
  | { readonly isDone: true; readonly match: ReceivedMatch | null }
  | { readonly isDone: false; readonly error: unknown }

export type CommandDeliveryOptions = {
  gateway: MatchGateway
  store: CommandStore
  ids: CommandIds
  storeMatch: (match: ReceivedMatch) => Promise<void>
  /** What is on the screen may be old by then, or there may be no screen at all. */
  onFailure: (failure: FailedCommand) => void
}

/** Sends one at a time, in the order they were given. */
export function createCommandDelivery({ gateway, store, ids, storeMatch, onFailure }: CommandDeliveryOptions) {
  /** Never sent, because what they were about did not work. */
  const dropped = new Map<GivenCommand, unknown>()
  /** Undoes what nobody knows whether the server recorded. */
  const doubtfulUndos = new Set<GivenCommand>()
  /** Commands that some try may have written, until the server says otherwise. */
  const maybeWritten = new Set<string>()
  let last: Promise<unknown> = Promise.resolve()

  function enqueue(given: GivenCommand): Promise<Settlement> {
    store.add(given)
    const settled = last.then(() => deliver(given))
    last = settled
    return settled
  }

  async function deliver(given: GivenCommand): Promise<Settlement> {
    if (dropped.has(given)) return { isDone: false, error: dropped.get(given) }
    try {
      const match = await (doubtfulUndos.has(given) ? undoIfRecorded(given.command) : send(given))
      if (match) await storeMatch(match)
      ids.settle(given)
      maybeWritten.delete(identityOf(given))
      store.remove([given])
      return { isDone: true, match }
    } catch (error) {
      if (error instanceof GatewayUnavailable) ids.keep(given)
      if (error instanceof AnswerLost) maybeWritten.add(identityOf(given))
      if (error instanceof CommandRefused) maybeWritten.delete(identityOf(given))
      fail(given, error)
      return { isDone: false, error }
    }
  }

  async function send({ intent, command, momentMs, clientEventId, needsNewClock }: GivenCommand) {
    if (!needsNewClock) return answerTo(command)
    const match = await gateway.load()
    if (!match) throw new CommandRefused("not_found")
    const counted = commandOf(intent, { match, momentMs, clientEventId })
    return counted ? answerTo(counted) : match
  }

  async function undoIfRecorded(command: GatewayCommand): Promise<ReceivedMatch> {
    try {
      return await answerTo(command)
    } catch (error) {
      if (!(error instanceof CommandRefused) || error.code !== "not_found") throw error
      // The server says the same when it is the match that is gone.
      const match = await gateway.load()
      if (!match || match.events.some(({ id }) => command.type === "undo" && id === command.targetId)) throw error
      return match
    }
  }

  async function answerTo(command: GatewayCommand): Promise<ReceivedMatch> {
    const result = await gateway.send(command)
    if (result.status === "rejected") throw new CommandRefused(result.code, result.message, result.cause)
    return result.match
  }

  function fail(given: GivenCommand, error: unknown): void {
    const isInDoubt = !(error instanceof CommandRefused) && maybeWritten.has(identityOf(given))
    const related = store.getSnapshot().pending.filter((other) => other !== given && dependsOn(other, given))
    const undo = isInDoubt ? related.find(({ command }) => command.type === "undo") : undefined
    const dependents = related.filter((other) => other !== undo)
    for (const dependent of dependents) dropped.set(dependent, error)
    store.remove([given, ...dependents])
    // Whether it was recorded no longer matters to who undid it: only the undo has something to tell.
    if (undo) doubtfulUndos.add(undo)
    // Whoever has to sign in again is told that instead.
    else tellFailure({ ...given, error, mayBeWritten: isInDoubt && error instanceof GatewayUnavailable })
    // An assist, or an undo, goes without saying with its goal, but the match that did not end does not.
    for (const dependent of dependents) {
      if (dependent.command.type === "finish") onFailure({ ...dependent, error, mayBeWritten: false })
    }
  }

  function tellFailure(failure: FailedCommand): void {
    if (failure.command.type !== "finish") store.addFailure(failure)
    onFailure(failure)
  }

  return { enqueue, fail }
}

/** The same for every try of a command. A pause and its end share the id. */
function identityOf({ intent, command }: GivenCommand): string {
  return `${keyOf(intent)} ${String(idIn(command))}`
}

/** Whoever ends the match agreed with everything that was on the screen. */
function dependsOn({ command }: GivenCommand, failed: GivenCommand): boolean {
  if (command.type === "finish") return true
  if (command.type === "undo") return command.targetId === idIn(failed.command)
  return command.type === "assist" && command.goalEventId === idIn(failed.command)
}
