import type { LiveUpdate } from "@meujogo/shared"
import type { AccessAnswer } from "./live-access"
import { createRetryWait } from "./retry-wait"
import { listenToChannel, type EventSourceLike, type SessionChannel } from "./session-channel"

interface SessionStreamOptions {
  createSource: () => EventSourceLike
  /** Asked before each channel. Rejects when the answer is not known, and then it is asked again later. */
  confirmAccess: (opening: { isRetry: boolean }) => Promise<AccessAnswer>
  onReady: (opening: { isReconnection: boolean }) => void
  onUpdate: (update: LiveUpdate) => void
  onLost: () => void
}

export interface SessionStream {
  /** For when the screen or the network is back: a channel that they took away does not wait for its next try. */
  wake(): void
  close(): void
}

type State = { name: "confirming" | "waiting" | "closed" } | { name: "open"; channel: SessionChannel }

/**
 * Keeps one channel open until it is closed or the access is denied. The browser would reconnect by itself, but
 * with the cookie of whoever is signed in by then, and not after an answer that is an error.
 */
export function openSessionStream(options: SessionStreamOptions): SessionStream {
  const retryWait = createRetryWait(() => void connect())
  let state: State = { name: "confirming" }
  let isLost = false
  /** The API answered, but not with a channel. It does not tell why, and one of the reasons is too many tries. */
  let isRefused = false

  const isClosed = () => state.name === "closed"

  async function connect(): Promise<void> {
    state = { name: "confirming" }
    const answer = await options.confirmAccess({ isRetry: isLost }).catch(() => "unknown" as const)
    if (isClosed()) return
    if (answer === "allowed") state = { name: "open", channel: listen() }
    else if (answer === "unknown") retryLater()
    else giveUp()
  }

  function listen(): SessionChannel {
    let hasOpened = false
    return listenToChannel({
      source: options.createSource(),
      onReady: () => {
        const isReconnection = isLost
        isLost = false
        isRefused = false
        hasOpened = true
        options.onReady({ isReconnection })
      },
      onStay: retryWait.reset,
      onUpdate: options.onUpdate,
      onEnd: () => {
        isRefused = !hasOpened
        retryLater()
      },
    })
  }

  function retryLater(): void {
    state = { name: "waiting" }
    retryWait.start()
    noteLost()
  }

  function giveUp(): void {
    close()
    noteLost()
  }

  function noteLost(): void {
    if (isLost) return
    isLost = true
    options.onLost()
  }

  function wake(): void {
    if (state.name === "open") state.channel.endIfSilent()
    if (state.name === "open" || isRefused) return
    // The first try can still be too early.
    retryWait.reset()
    if (state.name !== "waiting") return
    retryWait.cancel()
    void connect()
  }

  function close(): void {
    if (state.name === "open") state.channel.close()
    retryWait.cancel()
    state = { name: "closed" }
  }

  void connect()
  return { wake, close }
}
