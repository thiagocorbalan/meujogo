import type { DeviceMoment } from "../../../lib/server-clock"
import { isRecorded, isVoided } from "./build-match-view"
import { createCommandDelivery } from "./command-delivery"
import type { CommandQueue, GivenCommand, QueuedCommand, QueuedCommands, RejectionElsewhere } from "./command-queue"
import { CommandRefused, GatewayUnavailable, rethrowUnanswered, SignInRequired, type MatchGateway, type ReceivedMatch } from "./match-gateway"
import { createDoubtfulCommands, type Correction } from "./doubtful-commands"
import { dependentsOf, dependsOn, isExpired, isForgettable } from "./queue-rules"
import { createSendingStops, type SendingStopsOptions } from "./sending-stops"
import { createQueueView, type Settlement } from "./queue-view"
import { createRefusedCommands, type RefusedCommandsOptions } from "./refused-commands"

const FIRST_WAIT_MS = 2_000
const LONGEST_WAIT_MS = 60_000

/** The code of what was given too long ago to be sent. */
export const EXPIRED = "expired"

/** The end was asked with something of the score still without an answer. */
export const COMMANDS_PENDING = "commands_pending"

export type CommandSenderOptions = SendingStopsOptions & {
  gateway: MatchGateway
  queue: CommandQueue
  now: () => DeviceMoment
  storeMatch: (match: ReceivedMatch) => Promise<void>
  /** Brings the match with what was not read after it was sent. `null` when it cannot. */
  reread: () => Promise<ReceivedMatch | null>
  /** Whether it is still the person who gave the commands that would sign them. */
  canSend: () => boolean
  /** The device could not keep it, so it was never sent. */
  onNotKept: (given: GivenCommand) => void
  onRejected: RefusedCommandsOptions["onRejected"]
  onRefused?: RefusedCommandsOptions["onRefused"]
}

export type CommandSender = ReturnType<typeof createCommandSender>

/** Keeps each command on the device and sends one at a time, in the order they were given, for as long as it takes. */
export function createCommandSender(options: CommandSenderOptions) {
  const { gateway, queue, now, storeMatch, reread, canSend, onNotKept, onRejected, onRefused } = options
  const { answerTo, deliver } = createCommandDelivery(gateway)
  const doubtful = createDoubtfulCommands(gateway)
  const stops = createSendingStops(options)
  const view = createQueueView(stops.getState)
  const refused = createRefusedCommands({ queue, now, isOfPage: view.isOfPage, onRejected, onRefused })
  let isClosed = false
  let lastTurn: Promise<unknown> = Promise.resolve()
  let lastAppend: Promise<unknown> = Promise.resolve()
  let isAsked = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let failures = 0

  const stopFollowing = queue.subscribe((rejection) => void followOtherTab(rejection).catch(tryLater))
  void open()

  /** Whatever another tab is sending meanwhile. */
  async function open(): Promise<void> {
    view.startReading()
    try {
      await refresh()
    } catch {
      if (!isClosed) view.failReading()
    }
  }

  /** With a `correction`, it only goes after the hour of the server is known again. */
  function add(given: GivenCommand, correction?: Correction): Promise<Settlement> {
    doubtful.add(given, correction)
    view.give(given)
    return new Promise((resolve) => {
      const appended = queue.append(given)
      lastAppend = Promise.allSettled([lastAppend, appended])
      appended.then(
        (one) => {
          if (isClosed) return
          view.keep(given, one, resolve)
          send()
        },
        (error: unknown) => {
          view.drop(given)
          doubtful.forget(given)
          refused.lose(given.command)
          resolve({ isDone: false, error })
          onNotKept(given)
        }
      )
    })
  }

  /** Over once everything was tried. */
  async function sendAgain(): Promise<void> {
    if (view.getStatus() === "failed") void open()
    if (stops.getState() === "held") {
      stops.resumed()
      view.publish()
    }
    send()
    await lastTurn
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
      if (view.answeredKeys().length > 0) tryLater()
      else failures = 0
      stops.emptied()
      view.publish()
    } catch (error) {
      stop(error, isRepeated)
    }
    if (canSend()) await refused.tell().catch(() => {})
  }

  function stop(error: unknown, isRepeated: boolean): void {
    if (!(error instanceof SignInRequired)) tryLater()
    stops.stopped(error, view.unsent(), !isRepeated)
    view.publish()
  }

  function tryLater(): void {
    clearTimeout(timer)
    if (isClosed) return
    timer = setTimeout(() => send({ isRepeated: true }), Math.min(FIRST_WAIT_MS * 2 ** failures, LONGEST_WAIT_MS))
    failures += 1
  }

  async function sendInOrder(): Promise<void> {
    const answered = view.answeredKeys()
    if (answered.length > 0) await takeOut(answered)
    for (;;) {
      if (!canSend()) throw new SignInRequired()
      const left = await readLeft()
      const [next] = left
      if (!next) return
      const { wallMs } = now()
      const old = left.find((one) => isExpired(one, wallMs))
      if (old && isForgettable(old, wallMs) && !view.isOfPage(old.key)) await settle([old, ...dependentsOf(left, old)], { isDone: false, error: new CommandRefused(EXPIRED) })
      else if (old) await reject(old, new CommandRefused(EXPIRED), left)
      else if (refused.isLost(next.command)) await settle([next], { isDone: false, error: new CommandRefused("not_found") })
      else await sendOne(next, left)
    }
  }

  async function readLeft(): Promise<QueuedCommand[]> {
    return view.withoutAnswer((await refresh()).pending)
  }

  async function sendOne(one: QueuedCommand, left: readonly QueuedCommand[]): Promise<void> {
    try {
      const match = await deliver(await doubtful.settle(one))
      failures = 0
      if (match) await store(match)
      else land(one)
      // The server takes a repeated event as done, also when another device voided it after the try that got no answer.
      if (match && isVoided(one.command, match)) throw new CommandRefused("voided_event")
      stops.sent({ isJustGiven: view.isWaiting(one.key) })
      await settle([one], { isDone: true, match })
    } catch (error) {
      if (!(error instanceof CommandRefused)) throw error
      failures = 0
      await reject(one, error, left)
    }
  }

  /** Nobody waits for the match to be read, which can take as long as a command. */
  function land(one: QueuedCommand): void {
    view.land(one)
    reread().then((match) => (match ? view.dropLanded() : undefined), () => {})
  }

  async function store(match: ReceivedMatch): Promise<void> {
    await storeMatch(match)
    view.dropLanded()
  }

  async function settle(ones: readonly QueuedCommand[], settlement: Settlement): Promise<void> {
    const keys = ones.map(({ key }) => key)
    ones.forEach(doubtful.forget)
    view.settle(keys, settlement)
    await takeOut(keys)
  }

  async function reject(one: QueuedCommand, error: CommandRefused, left: readonly QueuedCommand[]): Promise<void> {
    const others = dependentsOf(left, one)
    const dependents = others.map(({ key }) => key)
    const keys = [one.key, ...dependents]
    ;[one, ...others].forEach(doubtful.forget)
    view.settle(keys, { isDone: false, error })
    if (await refused.add(one, error, dependents)) view.forget(keys)
  }

  /** One that cannot be taken out now has its answer all the same, so it is not sent again and does not hold the next. */
  async function takeOut(keys: readonly number[]): Promise<void> {
    try {
      await queue.settle(keys)
      view.forget(keys)
    } catch {
      // Tried again later, as what did not get there.
    }
  }

  async function refresh(): Promise<QueuedCommands> {
    const changes = view.getChanges()
    const read = await queue.read()
    if (isClosed) return read
    if (changes !== view.getChanges()) return refresh()
    read.rejected.forEach((one) => refused.learn(one, one, view.isWaiting(one.key)))
    const missing = view.missingFrom(read.pending).filter((one) => !refused.reasonOf(one))
    if (missing.length > 0) {
      await learnWhatIsLost(missing)
      if (isClosed) return read
      if (changes !== view.getChanges()) return refresh()
    }
    for (const { one, resolve } of view.update(read, now().wallMs)) {
      doubtful.forget(one)
      const error = refused.reasonOf(one)
      if (!error) stops.sent({ isJustGiven: true })
      resolve(error ? { isDone: false, error } : { isDone: true, match: null })
    }
    return read
  }

  /** Another tab may have sent them, or they were only cleaned from the device: the match tells which. */
  async function learnWhatIsLost(missing: readonly QueuedCommand[]): Promise<void> {
    const match = await gateway.load().catch(rethrowUnanswered)
    if (isClosed) return
    if (match) await storeMatch(match)
    const lost = missing.filter((one) => !refused.reasonOf(one) && !(match && isRecorded(doubtful.asSettled(one), match)))
    for (const one of lost) {
      const isOfAnother = lost.some((other) => dependsOn(one.command, other.command))
      refused.miss(one, EXPIRED, view.isOfPage(one.key) && !isOfAnother)
    }
  }

  /** What it sent leaves this screen only with the match that has it. */
  async function followOtherTab(rejection: RejectionElsewhere | null): Promise<void> {
    const one = rejection && view.find(rejection.key)
    if (one) refused.learn(one, rejection, view.isWaiting(one.key))
    await refresh()
    if (refused.hasUnwritten() && canSend()) await refused.tell()
  }

  /** What waits stays on the device, for when the account is back. */
  function close(): void {
    isClosed = true
    clearTimeout(timer)
    stopFollowing()
    view.clear()
    // An answer on its way still takes its command out.
    void Promise.allSettled([lastTurn, lastAppend]).then(() => queue.close())
  }

  return {
    add,
    send: sendAgain,
    finish,
    close,
    getStatus: view.getStatus,
    getPending: view.getShown,
    /** The same, as they go to the server. With a `match` that is not in doubt, none of them is any more. */
    getSettled: (match: ReceivedMatch | null) => {
      if (match) doubtful.settleAll(match)
      return view.getShown().map(doubtful.asSettled)
    },
    getOutbox: view.getOutbox,
    hasUnsent: () => view.unsent().length > 0,
    subscribe: view.subscribe,
  }
}
