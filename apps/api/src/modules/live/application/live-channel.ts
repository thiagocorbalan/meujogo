import { DomainError } from "../../../kernel/domain-error.js"
import type { SessionChange } from "../../../kernel/live-updates.js"

const HEARTBEAT_MS = 30_000

export interface LiveSeat {
  readonly groupId: string
  readonly sessionId: string
  readonly userId: string
}

export type LiveMessage =
  | { readonly type: "ready" }
  | { readonly type: "ping" }
  | ({ readonly type: "update" } & Pick<SessionChange, "changes" | "matchId">)

export interface LiveListener {
  receive(message: LiveMessage): void
  /** The server ended the channel. Not called for who left by itself. */
  end(): void
}

/** Rejects when whoever listens no longer may. */
export type ConfirmAccess = () => Promise<void>

export interface ChannelObserver {
  closed(channel: LiveChannel): void
  /** A confirmation failed for a reason other than a lost access. */
  failed(error: unknown): void
}

/** One open connection, which stays only while its access is confirmed. */
export class LiveChannel {
  private readonly heartbeat: ReturnType<typeof setInterval>
  private isConfirming = false
  private isClosed = false

  constructor(
    readonly seat: LiveSeat,
    private readonly listener: LiveListener,
    private readonly confirmAccess: ConfirmAccess,
    private readonly observer: ChannelObserver
  ) {
    this.heartbeat = setInterval(() => void this.beat(), HEARTBEAT_MS)
  }

  send(message: LiveMessage): void {
    if (!this.isClosed) this.listener.receive(message)
  }

  close(): void {
    if (this.isClosed) return
    this.isClosed = true
    clearInterval(this.heartbeat)
    this.observer.closed(this)
  }

  end(): void {
    if (this.isClosed) return
    this.close()
    this.listener.end()
  }

  private async beat(): Promise<void> {
    // An access that takes this long to confirm is not confirmed.
    if (this.isConfirming) return this.end()
    this.isConfirming = true
    try {
      await this.confirmAccess()
      this.send({ type: "ping" })
    } catch (error) {
      this.end()
      if (!(error instanceof DomainError)) this.observer.failed(error)
    } finally {
      this.isConfirming = false
    }
  }
}
