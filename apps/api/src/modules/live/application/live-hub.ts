import type {
  LiveUpdates,
  SessionChange,
} from "../../../kernel/live-updates.js"
import {
  LiveUpdatesUnavailableError,
  TooManyLiveConnectionsError,
} from "../domain/live-errors.js"
import {
  LiveChannel,
  type ConfirmAccess,
  type LiveListener,
  type LiveSeat,
} from "./live-channel.js"

const MAX_CONNECTIONS_PER_ACCOUNT = 10

/** Who is listening now, in the memory of this server. */
export class LiveHub implements LiveUpdates {
  private readonly channels = new Set<LiveChannel>()
  private isStopped = false

  constructor(private readonly reportFailure: (error: unknown) => void) {}

  get connectionCount(): number {
    return this.channels.size
  }

  /** Takes the place and starts at once: nothing gets in between two openings. */
  open(
    seat: LiveSeat,
    listener: LiveListener,
    confirmAccess: ConfirmAccess
  ): LiveChannel {
    if (this.isStopped) throw new LiveUpdatesUnavailableError()
    if (this.countOf(seat.userId) >= MAX_CONNECTIONS_PER_ACCOUNT) {
      throw new TooManyLiveConnectionsError()
    }
    const channel = new LiveChannel(seat, listener, confirmAccess, {
      closed: (closed) => this.channels.delete(closed),
      failed: this.reportFailure,
    })
    this.channels.add(channel)
    channel.send({ type: "ready" })
    return channel
  }

  publish({ groupId, sessionId, changes, matchId }: SessionChange): void {
    for (const channel of this.channels) {
      const { seat } = channel
      if (seat.groupId !== groupId || seat.sessionId !== sessionId) continue
      channel.send({ type: "update", changes, ...(matchId && { matchId }) })
    }
  }

  closeAll(): void {
    this.isStopped = true
    for (const channel of this.channels) channel.end()
  }

  private countOf(userId: string): number {
    return [...this.channels].filter(({ seat }) => seat.userId === userId)
      .length
  }
}
