import { liveUpdateSchema, type LiveUpdate } from "@meujogo/shared"

/** More than two of the signs of life that the API sends every 30 s. */
const SILENCE_MS = 70_000
const FIRST_WAIT_MS = 2_000
const LONGEST_WAIT_MS = 30_000

export type ReopenAnswer = "allowed" | "denied"

/** What the channel needs of the `EventSource` of the browser. */
export type EventSourceLike = Pick<EventTarget, "addEventListener"> & { close(): void }

export interface Clock {
  /** Goes on while the device sleeps, which the timers may not. */
  now(): number
  setTimer(work: () => void, waitMs: number): number
  clearTimer(timer: number): void
}

interface SessionStreamOptions {
  createSource: () => EventSourceLike
  /** Asked before each new channel. Rejects when the answer is not known, and then it is asked again later. */
  confirmAccess: () => Promise<ReopenAnswer>
  onReady: (opening: { isReconnection: boolean }) => void
  onUpdate: (update: LiveUpdate) => void
  onLost: () => void
  clock?: Clock
  random?: () => number
}

export interface SessionStream {
  /** For when the screen is seen again: a dead channel does not wait for its next try. */
  wake(): void
  close(): void
}

const browserClock: Clock = {
  now: () => Date.now(),
  setTimer: (work, waitMs) => window.setTimeout(work, waitMs),
  clearTimer: (timer) => window.clearTimeout(timer),
}

/**
 * Keeps one channel open until it is closed or the access is denied. The browser would reconnect by itself, but
 * with the cookie of whoever is signed in by then, and not after an answer that is an error.
 */
export function openSessionStream({
  createSource,
  confirmAccess,
  onReady,
  onUpdate,
  onLost,
  clock = browserClock,
  random = Math.random,
}: SessionStreamOptions): SessionStream {
  let source: EventSourceLike | undefined
  /** Of the silence while there is a channel, and of the next try while there is none. */
  let timer: number | undefined
  let lastSignalAt = 0
  let failures = 0
  let isLost = false
  let isClosed = false

  function open(): void {
    source = createSource()
    source.addEventListener("ready", () => {
      noteSignal()
      const isReconnection = isLost
      isLost = false
      onReady({ isReconnection })
    })
    source.addEventListener("ping", noteStay)
    source.addEventListener("update", (event) => {
      noteStay()
      const update = parseUpdate((event as MessageEvent<string>).data)
      if (update) onUpdate(update)
    })
    source.addEventListener("error", lose)
    noteSignal()
  }

  function noteSignal(): void {
    lastSignalAt = clock.now()
    startTimer(lose, SILENCE_MS)
  }

  /** Only now is it known to work: a channel can also open and fall at once, time after time. */
  function noteStay(): void {
    noteSignal()
    failures = 0
  }

  function lose(): void {
    dropSource()
    retryLater()
    if (isLost) return
    isLost = true
    onLost()
  }

  function retryLater(): void {
    const longestMs = Math.min(FIRST_WAIT_MS * 2 ** failures, LONGEST_WAIT_MS)
    failures += 1
    // So that the devices that a restart of the API drops together do not come back together.
    startTimer(() => void reopen(), (longestMs / 2) * (1 + random()))
  }

  async function reopen(): Promise<void> {
    stopTimer()
    const answer = await confirmAccess().catch(() => "unknown" as const)
    if (isClosed) return
    if (answer === "allowed") open()
    if (answer === "unknown") retryLater()
  }

  function wake(): void {
    if (source && clock.now() - lastSignalAt >= SILENCE_MS) lose()
    const isWaitingToRetry = !source && timer !== undefined
    if (isWaitingToRetry) void reopen()
  }

  function close(): void {
    isClosed = true
    dropSource()
    stopTimer()
  }

  function dropSource(): void {
    source?.close()
    source = undefined
  }

  function startTimer(work: () => void, waitMs: number): void {
    stopTimer()
    timer = clock.setTimer(work, waitMs)
  }

  function stopTimer(): void {
    if (timer !== undefined) clock.clearTimer(timer)
    timer = undefined
  }

  open()
  return { wake, close }
}

function parseUpdate(data: string): LiveUpdate | null {
  try {
    return liveUpdateSchema.parse(JSON.parse(data))
  } catch {
    return null
  }
}
