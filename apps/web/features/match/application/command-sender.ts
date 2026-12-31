import type { DeviceMoment } from "../../../lib/server-clock"
import { isVoided } from "./build-match-view"
import { createCommandDelivery } from "./command-delivery"
import type { CommandQueue, GivenCommand, QueuedCommand, QueuedCommands, RejectionElsewhere } from "./command-queue"
import { CommandRefused, GatewayUnavailable, SignInRequired, type MatchGateway, type ReceivedMatch } from "./match-gateway"
import { dependentsOf, isExpired, isForgettable } from "./queue-rules"
import { createSendingStops, type SendingStopsOptions } from "./sending-stops"
import { createRefusedCommands, type RefusedCommandsOptions } from "./refused-commands"

const FIRST_WAIT_MS = 2_000
const LONGEST_WAIT_MS = 60_000

/** The code of what was given too long ago to be sent. */
export const EXPIRED = "expired"

/** The end was asked with something of the score still without an answer. */
export const COMMANDS_PENDING = "commands_pending"

export type Settlement =
  /** Without a match when it was another tab that sent it, or it could not be read after it. */
  | { readonly isDone: true; readonly match: ReceivedMatch | null }
  | { readonly isDone: false; readonly error: unknown }

export type CommandSenderOptions = SendingStopsOptions & {
  gateway: MatchGateway
  queue: CommandQueue
  now: () => DeviceMoment
  storeMatch: (match: ReceivedMatch) => Promise<void>
  /** Brings the match with what another tab sent, or with what was not read after it. `null` when it cannot. */
  reread: () => Promise<ReceivedMatch | null>
  /** Whether it is still the person who gave the commands that would sign them. */
  canSend: () => boolean
  /** The device could not keep it, so it was never sent. */
  onNotKept: (given: GivenCommand) => void
  onRejected: RefusedCommandsOptions["onRejected"]
}

/** Until it is `ready`, the score can be missing what was given before. */
export type QueueStatus = "reading" | "ready" | "failed"

export type CommandSender = ReturnType<typeof createCommandSender>

/** Keeps each command on the device and sends one at a time, in the order they were given, for as long as it takes. */
export function createCommandSender(options: CommandSenderOptions) {
  const { gateway, queue, now, storeMatch, reread, canSend, onNotKept, onRejected } = options
  const { answerTo, deliver } = createCommandDelivery(gateway)
  const refused = createRefusedCommands({ queue, now, isOfPage: (key) => ofPage.has(key), onRejected })
  const stops = createSendingStops(options)
  const listeners = new Set<() => void>()
  let pending: readonly GivenCommand[] = []
  let kept: readonly QueuedCommand[] = []
  const unkept = new Set<GivenCommand>()
  /** With an answer, even if the device could not take them out of the queue yet. */
  const answered = new Set<number>()
  /** On the server, but not yet in a match that was read. */
  let landed: readonly GivenCommand[] = []
  /** Given in this page. */
  const waiting = new Map<number, { one: QueuedCommand; resolve: (settlement: Settlement) => void }>()
  /** Given in this page, or left by one that was closed before it opened. */
  const ofPage = new Set<number>()
  let status: QueueStatus = "reading"
  /** How many times what is known of the queue changed: a reading asked before the last one is already old. */
  let changes = 0
  let isClosed = false
  let lastTurn: Promise<unknown> = Promise.resolve()
  let lastAppend: Promise<unknown> = Promise.resolve()
  let isAsked = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let failures = 0

  const stopFollowing = queue.subscribe((rejection) => void followOtherTab(rejection).catch(() => {}))
  void open()

  function publish(): void {
    pending = [...landed, ...unsent()]
    listeners.forEach((listener) => listener())
  }

  function unsent(): GivenCommand[] {
    return [...kept.filter(({ key }) => !answered.has(key)), ...unkept]
  }

  /** Whatever another tab is sending meanwhile. */
  async function open(): Promise<void> {
    status = "reading"
    try {
      await refresh()
    } catch {
      if (isClosed) return
      status = "failed"
      publish()
    }
  }

  function add(given: GivenCommand): Promise<Settlement> {
    unkept.add(given)
    publish()
    return new Promise((resolve) => {
      const appended = queue.append(given)
      lastAppend = Promise.allSettled([lastAppend, appended])
      appended.then(
        (one) => {
          if (isClosed) return
          waiting.set(one.key, { one, resolve })
          ofPage.add(one.key)
          unkept.delete(given)
          changes += 1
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

  function sendAgain(): void {
    if (status === "failed") void open()
    send()
  }

  /** Goes through the queue again, now. */
  function send({ isRepeated = false } = {}): void {
    if (isAsked || isClosed) return
    isAsked = true
    void inTurn(async () => {
      isAsked = false
      await sendAll({ isRepeated })
    }).catch((error: unknown) => {
      isAsked = false
      stop(error, isRepeated)
    })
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
      if (match) await store(match)
      return { isDone: true, match }
    } catch (error) {
      const match = error instanceof GatewayUnavailable ? await gateway.load().catch(() => null) : null
      if (match) await store(match)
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
      stops.emptied()
    } catch (error) {
      stop(error, isRepeated)
    }
    if (canSend()) await refused.tell().catch(() => {})
  }

  function stop(error: unknown, isRepeated: boolean): void {
    if (!(error instanceof SignInRequired)) tryLater()
    stops.stopped(error, unsent(), !isRepeated)
  }

  function tryLater(): void {
    clearTimeout(timer)
    if (isClosed) return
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
      if (match) await store(match)
      else land(one)
      // The server takes a repeated event as done, also when another device voided it after the try that got no answer.
      if (match && isVoided(one.command, match)) throw new CommandRefused("voided_event")
      stops.sent({ isJustGiven: waiting.has(one.key) })
      await settle([one], { isDone: true, match })
    } catch (error) {
      if (!(error instanceof CommandRefused)) throw error
      await reject(one, error, left)
    }
  }

  /** Nobody waits for the match to be read, which can take as long as a command. */
  function land(one: QueuedCommand): void {
    landed = [...landed, one]
    reread().then((match) => (match ? dropLanded() : undefined), () => {})
  }

  async function store(match: ReceivedMatch): Promise<void> {
    await storeMatch(match)
    dropLanded()
  }

  function dropLanded(): void {
    if (landed.length === 0) return
    landed = []
    publish()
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
      waiting.get(key)?.resolve(settlement)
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
    changes += 1
    kept = kept.filter(({ key }) => !keys.includes(key))
    keys.forEach((key) => answered.delete(key))
  }

  async function refresh(): Promise<QueuedCommands> {
    const before = changes
    const read = await queue.read()
    if (isClosed) return read
    if (before !== changes) return refresh()
    changes += 1
    read.rejected.forEach((one) => refused.learn(one, one, waiting.has(one.key)))
    if (status !== "ready") [...read.pending, ...read.rejected].forEach(({ key }) => ofPage.add(key))
    kept = read.pending
    status = "ready"
    publish()
    for (const [key, { one, resolve }] of waiting) {
      if (kept.some((left) => left.key === key)) continue
      waiting.delete(key)
      const error = refused.reasonOf(one)
      if (!error) stops.sent({ isJustGiven: true })
      resolve(error ? { isDone: false, error } : { isDone: true, match: null })
    }
    return read
  }

  /** What it sent leaves this screen only with the match that has it. */
  async function followOtherTab(rejection: RejectionElsewhere | null): Promise<void> {
    const one = rejection && kept.find(({ key }) => key === rejection.key)
    const hasToTell = one ? refused.learn(one, rejection, waiting.has(one.key)) : false
    const { pending: left } = await queue.read()
    const isSentThere = kept.some(({ key }) => !answered.has(key) && !left.some((one) => one.key === key))
    if (isSentThere) await reread().catch(() => {})
    await refresh()
    if (hasToTell && canSend()) await refused.tell()
  }

  /** What waits stays on the device, for when the account is back. */
  function close(): void {
    isClosed = true
    status = "reading"
    clearTimeout(timer)
    stopFollowing()
    listeners.clear()
    waiting.clear()
    unkept.clear()
    kept = []
    landed = []
    pending = []
    // An answer on its way still takes its command out.
    void Promise.allSettled([lastTurn, lastAppend]).then(() => queue.close())
  }

  return {
    add,
    send: sendAgain,
    finish,
    close,
    getStatus: () => status,
    /** With what is on the server, and the match of the screen does not have yet. */
    getPending: () => pending,
    hasUnsent: () => unsent().length > 0,
    subscribe(onChange: () => void): () => void {
      listeners.add(onChange)
      return () => void listeners.delete(onChange)
    },
  }
}
