import type {
  LiveUpdates,
  SessionChange,
} from "../../../kernel/live-updates.js"
import { LiveUpdatesUnavailableError } from "../domain/live-errors.js"
import {
  LiveChannel,
  type ConfirmAccess,
  type LiveListener,
  type LiveSeat,
} from "./live-channel.js"

const MAX_CONNECTIONS = 1000
/** Down to here it had room, and the next time it is full is another one. */
const CONNECTIONS_WITH_ROOM = 900
const MAX_CONNECTIONS_PER_ACCOUNT = 10

/** Who is listening now, in the memory of this server. */
export class LiveHub implements LiveUpdates {
  private readonly channels = new Set<LiveChannel>()
  private isStopped = false
  private isFullReported = false

  constructor(
    private readonly reportFailure: (error: unknown) => void,
    /** Called once for each time it fills up, at the first one refused. */
    private readonly reportFull: (connections: number) => void
  ) {}

  get connectionCount(): number {
    return this.channels.size
  }

  /**
   * Takes the place and starts at once: nothing gets in between two openings.
   * An account at its limit loses its oldest channel, which may be a connection
   * that dropped without telling the server.
   */
  open(
    seat: LiveSeat,
    listener: LiveListener,
    confirmAccess: ConfirmAccess
  ): LiveChannel {
    if (this.isStopped) throw new LiveUpdatesUnavailableError()
    const ofAccount = this.channelsOf(seat.userId)
    if (ofAccount.length >= MAX_CONNECTIONS_PER_ACCOUNT) ofAccount[0]?.end()
    if (this.channels.size >= MAX_CONNECTIONS) {
      this.noteFull()
      throw new LiveUpdatesUnavailableError()
    }
    const channel = new LiveChannel(seat, listener, confirmAccess, {
      closed: (closed) => this.giveBack(closed),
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

  private noteFull(): void {
    if (this.isFullReported) return
    this.isFullReported = true
    this.reportFull(this.channels.size)
  }

  private giveBack(channel: LiveChannel): void {
    this.channels.delete(channel)
    if (this.channels.size <= CONNECTIONS_WITH_ROOM) this.isFullReported = false
  }

  /** From the oldest to the latest. */
  private channelsOf(userId: string): LiveChannel[] {
    return [...this.channels].filter(({ seat }) => seat.userId === userId)
  }
}
