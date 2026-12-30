import { liveUpdateSchema, type LiveUpdate } from "@meujogo/shared"

/** More than two of the signs of life that the API sends every 30 s. */
const SILENCE_MS = 70_000

/** What the channel needs of the `EventSource` of the browser. */
export type EventSourceLike = Pick<EventTarget, "addEventListener"> & { close(): void }

interface SessionChannelOptions {
  source: EventSourceLike
  onReady: () => void
  /** Only after the opening is it known to work: a channel can also open and fall at once, time after time. */
  onStay: () => void
  onUpdate: (update: LiveUpdate) => void
  /** It failed or went silent. Not called for a `close`. */
  onEnd: () => void
}

export interface SessionChannel {
  /** For after the device slept, when the timer of the silence may not have run. */
  endIfSilent(): void
  close(): void
}

/** Listens to one `EventSource` until it fails or goes silent. */
export function listenToChannel({ source, onReady, onStay, onUpdate, onEnd }: SessionChannelOptions): SessionChannel {
  let lastSignalAt: number
  let silenceTimer: number | undefined

  function noteSignal(): void {
    lastSignalAt = Date.now()
    window.clearTimeout(silenceTimer)
    silenceTimer = window.setTimeout(end, SILENCE_MS)
  }

  function endIfSilent(): void {
    if (Date.now() - lastSignalAt >= SILENCE_MS) end()
  }

  function end(): void {
    close()
    onEnd()
  }

  function close(): void {
    window.clearTimeout(silenceTimer)
    source.close()
  }

  source.addEventListener("ready", () => {
    noteSignal()
    onReady()
  })
  source.addEventListener("ping", () => {
    noteSignal()
    onStay()
  })
  source.addEventListener("update", (event) => {
    noteSignal()
    onStay()
    const update = parseUpdate((event as MessageEvent<string>).data)
    if (update) onUpdate(update)
  })
  source.addEventListener("error", end)
  noteSignal()
  return { endIfSilent, close }
}

function parseUpdate(data: string): LiveUpdate | null {
  try {
    return liveUpdateSchema.parse(JSON.parse(data))
  } catch {
    return null
  }
}
