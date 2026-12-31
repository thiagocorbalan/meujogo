import type { LiveUpdate } from "@meujogo/shared"
import type { AccessAnswer } from "./live-access"
import { createRetryWait } from "./retry-wait"
import { listenToChannel, type EventSourceLike, type SessionChannel } from "./session-channel"

/** `offline` once the API could not be reached, and `closed` when nothing else is tried. */
export type LostChannel = "reconnecting" | "offline" | "closed"

interface SessionStreamOptions {
  createSource: () => EventSourceLike
  /** Asked before each channel, and again later when the answer is not known. */
  confirmAccess: (opening: { isRetry: boolean }) => Promise<AccessAnswer>
  onReady: (opening: { isReconnection: boolean }) => void
  onUpdate: (update: LiveUpdate) => void
  /** Each time that it is another one, until the channel is ready again. */
  onLost: (lost: LostChannel) => void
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
  let lost: LostChannel | null = null
  /**
   * The last channel ended before it was ready. The browser does not tell why, and it can be for too many tries: only
   * a connection that is known to be gone rules that out.
   */
  let isRefused = false

  const isClosed = () => state.name === "closed"

  async function connect(): Promise<void> {
    state = { name: "confirming" }
    const answer = await options.confirmAccess({ isRetry: lost !== null })
    if (isClosed()) return
    if (answer === "denied") return giveUp()
    if (answer === "allowed") {
      state = { name: "open", channel: listen() }
      return
    }
    if (answer === "unreachable") isRefused = false
    retryLater(answer === "unreachable" ? "offline" : "reconnecting")
  }

  function listen(): SessionChannel {
    let hasOpened = false
    return listenToChannel({
      source: options.createSource(),
      onReady: () => {
        const isReconnection = lost !== null
        lost = null
        isRefused = false
        hasOpened = true
        options.onReady({ isReconnection })
      },
      onStay: retryWait.reset,
      onUpdate: options.onUpdate,
      onEnd: () => {
        isRefused = !hasOpened
        retryLater("reconnecting")
      },
    })
  }

  function retryLater(reason: LostChannel): void {
    state = { name: "waiting" }
    retryWait.start()
    noteLost(reason)
  }

  function giveUp(): void {
    close()
    noteLost("closed")
  }

  function noteLost(reason: LostChannel): void {
    if (lost === reason) return
    lost = reason
    options.onLost(reason)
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
