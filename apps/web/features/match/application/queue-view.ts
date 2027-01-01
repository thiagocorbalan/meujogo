import type { SendingState } from "../../../lib/sending-state"
import type { GivenCommand, QueuedCommand, QueuedCommands } from "./command-queue"
import type { ReceivedMatch } from "./match-gateway"
import { isForgettable } from "./queue-rules"

/** Until it is `ready`, the score can be missing what was given before. */
export type QueueStatus = "reading" | "ready" | "failed"

export type Settlement =
  /** Without a match when it was another tab that sent it, or it could not be read after it. */
  | { readonly isDone: true; readonly match: ReceivedMatch | null }
  | { readonly isDone: false; readonly error: unknown }

/** What is not on the server yet, as far as this page knows, and how it goes. */
export type Outbox = { readonly unsent: readonly GivenCommand[]; readonly state: SendingState }

type Resolve = (settlement: Settlement) => void

/** What this page knows of the queue: what is on the screen, what is left to send and who waits for an answer. */
export function createQueueView(getState: () => SendingState) {
  const listeners = new Set<() => void>()
  let status: QueueStatus = "reading"
  let shown: readonly GivenCommand[] = []
  let outbox: Outbox = { unsent: [], state: "flowing" }
  let kept: readonly QueuedCommand[] = []
  /** Still being written on the device. */
  const unkept = new Set<GivenCommand>()
  /** With an answer, even if the device could not take them out of the queue yet. */
  const answered = new Set<number>()
  /** On the server, but not yet in a match that was read. */
  let landed: readonly GivenCommand[] = []
  /** Given in this page. */
  const waiting = new Map<number, { one: QueuedCommand; resolve: Resolve }>()
  /** Given in this page, or left by one that was closed before it opened, unless it was already too old by then. */
  const ofPage = new Set<number>()
  /** How many times what is known of the queue changed: a reading asked before the last one is already old. */
  let changes = 0

  function publish(): void {
    shown = [...landed, ...unsent()]
    outbox = { unsent: unsent(), state: getState() }
    listeners.forEach((listener) => listener())
  }

  function unsent(): GivenCommand[] {
    return [...withoutAnswer(kept), ...unkept]
  }

  function withoutAnswer(commands: readonly QueuedCommand[]): QueuedCommand[] {
    return commands.filter(({ key }) => !answered.has(key))
  }

  return {
    getStatus: () => status,
    /** With what is on the server, and the match of the screen does not have yet. */
    getShown: () => shown,
    getOutbox: () => outbox,
    /** Also for how the sending goes, which is not known here. */
    publish,
    unsent,
    withoutAnswer,
    answeredKeys: () => [...answered],
    find: (key: number) => kept.find((one) => one.key === key),
    /** Without an answer, and no longer in the queue. */
    missingFrom: (left: readonly QueuedCommand[]) => withoutAnswer(kept).filter(({ key }) => !left.some((one) => one.key === key)),
    isWaiting: (key: number) => waiting.has(key),
    isOfPage: (key: number) => ofPage.has(key),
    getChanges: () => changes,

    give(given: GivenCommand): void {
      unkept.add(given)
      publish()
    },
    /** It is safe on the device. */
    keep(given: GivenCommand, one: QueuedCommand, resolve: Resolve): void {
      waiting.set(one.key, { one, resolve })
      ofPage.add(one.key)
      unkept.delete(given)
      changes += 1
      if (!kept.some(({ key }) => key === one.key)) kept = [...kept, one]
      publish()
    },
    /** The device could not keep it. */
    drop(given: GivenCommand): void {
      unkept.delete(given)
      publish()
    },

    startReading(): void {
      status = "reading"
    },
    /** Unless another reading brought it meanwhile. */
    failReading(): void {
      if (status !== "reading") return
      status = "failed"
      publish()
    },
    /** Gives what was waiting here and is no longer in the queue. */
    update({ pending, rejected }: QueuedCommands, wallMs: number): { one: QueuedCommand; resolve: Resolve }[] {
      changes += 1
      if (status !== "ready") [...pending, ...rejected].filter((one) => !isForgettable(one, wallMs)).forEach(({ key }) => ofPage.add(key))
      kept = pending
      status = "ready"
      publish()
      const gone = [...waiting.values()].filter(({ one }) => !kept.some(({ key }) => key === one.key))
      gone.forEach(({ one }) => waiting.delete(one.key))
      return gone
    },

    settle(keys: readonly number[], settlement: Settlement): void {
      keys.forEach((key) => answered.add(key))
      publish()
      for (const key of keys) {
        waiting.get(key)?.resolve(settlement)
        waiting.delete(key)
      }
    },
    /** They are out of the queue. */
    forget(keys: readonly number[]): void {
      changes += 1
      kept = kept.filter(({ key }) => !keys.includes(key))
      keys.forEach((key) => answered.delete(key))
    },
    land(given: GivenCommand): void {
      landed = [...landed, given]
    },
    dropLanded(): void {
      if (landed.length === 0) return
      landed = []
      publish()
    },

    subscribe(onChange: () => void): () => void {
      listeners.add(onChange)
      return () => void listeners.delete(onChange)
    },
    clear(): void {
      status = "reading"
      listeners.clear()
      waiting.clear()
      unkept.clear()
      kept = []
      landed = []
      shown = []
    },
  }
}
