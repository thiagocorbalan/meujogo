import type { CommandIds } from "./command-ids"
import { idIn } from "./command-ids"
import { commandOf } from "./command-of"
import type { CommandStore, FailedCommand, GivenCommand } from "./command-store"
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
      const match = await send(given)
      if (match) await storeMatch(match)
      ids.settle(given)
      store.remove([given])
      return { isDone: true, match }
    } catch (error) {
      if (error instanceof GatewayUnavailable) ids.keep(given)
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

  async function answerTo(command: GatewayCommand): Promise<ReceivedMatch> {
    const result = await gateway.send(command)
    if (result.status === "rejected") throw new CommandRefused(result.code, result.message, result.cause)
    return result.match
  }

  function fail(given: GivenCommand, error: unknown): void {
    const dependents = store.getSnapshot().pending.filter((other) => other !== given && dependsOn(other, given))
    for (const dependent of dependents) dropped.set(dependent, error)
    store.remove([given, ...dependents])
    const failure = { ...given, error, mayBeWritten: error instanceof AnswerLost }
    if (given.command.type !== "finish") store.addFailure(failure)
    onFailure(failure)
    // An assist, or an undo, goes without saying with its goal, but the match that did not end does not.
    for (const dependent of dependents) {
      if (dependent.command.type === "finish") onFailure({ ...dependent, error, mayBeWritten: false })
    }
  }

  return { enqueue, fail }
}

/** Whoever ends the match agreed with everything that was on the screen. */
function dependsOn({ command }: GivenCommand, failed: GivenCommand): boolean {
  if (command.type === "finish") return true
  if (command.type === "undo") return command.targetId === idIn(failed.command)
  return command.type === "assist" && command.goalEventId === idIn(failed.command)
}
