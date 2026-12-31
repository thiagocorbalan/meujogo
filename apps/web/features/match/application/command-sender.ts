import type { DeviceMoment } from "../../../lib/server-clock"
import { isVoided } from "./build-match-view"
import { createCommandDelivery } from "./command-delivery"
import type { CommandQueue, GivenCommand, QueuedCommand, QueuedCommands } from "./command-queue"
import { CommandRefused, GatewayUnavailable, SignInRequired, type MatchGateway, type ReceivedMatch } from "./match-gateway"
import { dependentsOf, isExpired, isForgettable } from "./queue-rules"
import { createRefusedCommands, type RefusedCommandsOptions } from "./refused-commands"

const FIRST_WAIT_MS = 2_000
const LONGEST_WAIT_MS = 60_000

/** The code of what was given too long ago to be sent. */
export const EXPIRED = "expired"

/** The end was asked with something of the score still without an answer. */
export const COMMANDS_PENDING = "commands_pending"

export type Settlement =
  /** Without a match when it was another tab that sent it. */
  | { readonly isDone: true; readonly match: ReceivedMatch | null }
  | { readonly isDone: false; readonly error: unknown }

/** The first of them did not go, and the others wait behind it. */
export type SendingStop = {
  readonly error: unknown
  readonly pending: readonly GivenCommand[]
  /** Nobody asked for this try, nor did anything change since the last one. */
  readonly isRepeated: boolean
}

export type CommandSenderOptions = {
  gateway: MatchGateway
  queue: CommandQueue
  now: () => DeviceMoment
  storeMatch: (match: ReceivedMatch) => Promise<void>
  /** Brings the match with what another tab sent. */
  reread: () => Promise<unknown>
  /** Whether it is still the person who gave the commands that would sign them. */
  canSend: () => boolean
  /** The device could not keep it, so it was never sent. */
  onNotKept: (given: GivenCommand) => void
  onRejected: RefusedCommandsOptions["onRejected"]
  onStopped: (stop: SendingStop) => void
  /** There is nothing left to send, after a stop. */
  onSent: () => void
}

export type CommandSender = ReturnType<typeof createCommandSender>

/** Keeps each command on the device and sends one at a time, in the order they were given, for as long as it takes. */
export function createCommandSender(options: CommandSenderOptions) {
  const { gateway, queue, now, storeMatch, reread, canSend, onNotKept, onRejected, onStopped, onSent } = options
  const { answerTo, deliver } = createCommandDelivery(gateway)
  const refused = createRefusedCommands({ queue, now, onRejected })
  const listeners = new Set<() => void>()
  let pending: readonly GivenCommand[] = []
  let kept: readonly QueuedCommand[] = []
  const unkept = new Set<GivenCommand>()
  /** With an answer, even if the device could not take them out of the queue yet. */
  const answered = new Set<number>()
  const waiting = new Map<number, (settlement: Settlement) => void>()
  let lastTurn: Promise<unknown> = Promise.resolve()
  let isAsked = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let failures = 0
  let toldPending = 0

  queue.subscribe(() => void followOtherTab().catch(() => {}))

  function publish(): void {
    pending = [...kept.filter(({ key }) => !answered.has(key)), ...unkept]
    listeners.forEach((listener) => listener())
  }

  function add(given: GivenCommand): Promise<Settlement> {
    unkept.add(given)
    publish()
    return new Promise((resolve) => {
      queue.append(given).then(
        (one) => {
          waiting.set(one.key, resolve)
          unkept.delete(given)
          if (!kept.some(({ key }) => key === one.key)) kept = [...kept, one]
          publish()
          send()
        },
        (error: unknown) => {
          unkept.delete(given)
          refused.lose(given.command)
          publish()
          resolve({ isDone: false, error })
          onNotKept(given)
        }
      )
    })
  }

  /** Goes through the queue again, now. */
  function send({ isRepeated = false } = {}): void {
    if (isAsked) return
    isAsked = true
    void inTurn(async () => {
      isAsked = false
      await sendAll({ isRepeated })
    }).catch(() => {})
  }

  /** Only for the score that the person saw, so it never waits for a command nor goes after one. */
  async function finish(): Promise<Settlement> {
    try {
      return await inTurn(async () => {
        if (!canSend()) throw new SignInRequired()
        if ((await readLeft()).length > 0) {
          send()
          throw new CommandRefused(COMMANDS_PENDING)
        }
        return endMatch()
      })
    } catch (error) {
      return { isDone: false, error }
    }
  }

  async function endMatch(): Promise<Settlement> {
    try {
      const match = await answerTo({ type: "finish" })
      await storeMatch(match)
      return { isDone: true, match }
    } catch (error) {
      const match = error instanceof GatewayUnavailable ? await gateway.load().catch(() => null) : null
      if (match) await storeMatch(match)
      return match && match.status !== "in_progress" ? { isDone: true, match } : { isDone: false, error }
    }
  }

  function inTurn<Result>(task: () => Promise<Result>): Promise<Result> {
    const turn = lastTurn.then(() => queue.runAsOnlySender(task))
    lastTurn = turn.catch(() => {})
    return turn
  }

  async function sendAll({ isRepeated }: { isRepeated: boolean }): Promise<void> {
    clearTimeout(timer)
    try {
      await sendInOrder()
      failures = 0
      if (toldPending > 0) onSent()
      toldPending = 0
    } catch (error) {
      if (!(error instanceof SignInRequired)) tryLater()
      onStopped({ error, pending, isRepeated: isRepeated && pending.length === toldPending })
      toldPending = pending.length
    }
    if (canSend()) await refused.tell().catch(() => {})
  }

  function tryLater(): void {
    timer = setTimeout(() => send({ isRepeated: true }), Math.min(FIRST_WAIT_MS * 2 ** failures, LONGEST_WAIT_MS))
    failures += 1
  }

  async function sendInOrder(): Promise<void> {
    if (answered.size > 0) await takeOut([...answered])
    for (;;) {
      if (!canSend()) throw new SignInRequired()
      const left = await readLeft()
      const [next] = left
      if (!next) return
      const { wallMs } = now()
      const old = left.find((one) => isExpired(one, wallMs))
      if (old && isForgettable(old, wallMs)) await settle([old, ...dependentsOf(left, old)], { isDone: false, error: new CommandRefused(EXPIRED) })
      else if (old) await reject(old, new CommandRefused(EXPIRED), left)
      else if (refused.isLost(next.command)) await settle([next], { isDone: false, error: new CommandRefused("not_found") })
      else await sendOne(next, left)
    }
  }

  async function readLeft(): Promise<QueuedCommand[]> {
    return (await refresh()).pending.filter(({ key }) => !answered.has(key))
  }

  async function sendOne(one: QueuedCommand, left: readonly QueuedCommand[]): Promise<void> {
    try {
      const match = await deliver(one)
      await storeMatch(match)
      // The server takes a repeated event as done, also when another device voided it after the try that got no answer.
      if (isVoided(one.command, match)) throw new CommandRefused("voided_event")
      await settle([one], { isDone: true, match })
    } catch (error) {
      if (!(error instanceof CommandRefused)) throw error
      await reject(one, error, left)
    }
  }

  async function settle(ones: readonly QueuedCommand[], settlement: Settlement): Promise<void> {
    leaveScreen(ones, settlement)
    await takeOut(ones.map(({ key }) => key))
  }

  async function reject(one: QueuedCommand, error: CommandRefused, left: readonly QueuedCommand[]): Promise<void> {
    const dependents = dependentsOf(left, one)
    leaveScreen([one, ...dependents], { isDone: false, error })
    const keys = dependents.map(({ key }) => key)
    if (await refused.add(one, error, keys)) forget([one.key, ...keys])
  }

  function leaveScreen(ones: readonly QueuedCommand[], settlement: Settlement): void {
    ones.forEach(({ key }) => answered.add(key))
    publish()
    for (const { key } of ones) {
      waiting.get(key)?.(settlement)
      waiting.delete(key)
    }
  }

  /** One that cannot be taken out now has its answer all the same, so it is not sent again and does not hold the next. */
  async function takeOut(keys: readonly number[]): Promise<void> {
    try {
      await queue.settle(keys)
      forget(keys)
    } catch {
      // Tried again in the next round.
    }
  }

  function forget(keys: readonly number[]): void {
    kept = kept.filter(({ key }) => !keys.includes(key))
    keys.forEach((key) => answered.delete(key))
  }

  async function refresh(): Promise<QueuedCommands> {
    const read = await queue.read()
    kept = read.pending
    publish()
    for (const [key, resolve] of waiting) {
      if (kept.some((one) => one.key === key)) continue
      waiting.delete(key)
      resolve({ isDone: true, match: null })
    }
    return read
  }

  /** What it sent leaves this screen only with the match that has it. */
  async function followOtherTab(): Promise<void> {
    const { pending: left } = await queue.read()
    const isSentThere = kept.some(({ key }) => !answered.has(key) && !left.some((one) => one.key === key))
    if (isSentThere) await reread().catch(() => {})
    await refresh()
  }

  return {
    add,
    send: () => send(),
    finish,
    getPending: () => pending,
    subscribe(onChange: () => void): () => void {
      listeners.add(onChange)
      return () => void listeners.delete(onChange)
    },
  }
}
