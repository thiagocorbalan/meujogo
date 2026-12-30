import { NotFoundError } from "../../../kernel/domain-error.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import {
  resolveAttendance,
  type AttendanceActor,
  type AttendanceRequest,
  type Registration,
} from "../domain/attendance.js"
import { hasNotStarted } from "../domain/session-status.js"
import type { Session } from "../domain/session.js"
import {
  countOtherGoalkeepers,
  type AttendanceRecorder,
  type Author,
} from "./attendance-recorder.js"
import type { PlayerRef, PlayerRegistry } from "./ports/player-registry.js"
import type { OpenSessionsLock } from "./ports/session-lock.js"
import type { SessionRef } from "./session-ref.js"
import { toAttendanceSession } from "./session-roster.js"

export interface AttendanceOrder extends SessionRef {
  readonly actor: AttendanceActor
  readonly request: AttendanceRequest
  /** The account of who asked. */
  readonly changedBy: string
}

/** What the player and the operator do alike, once it is known whose answer it is. */
export class ChangeAttendance {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly sessions: OpenSessionsLock,
    private readonly registry: PlayerRegistry,
    private readonly recorder: AttendanceRecorder,
    private readonly now: () => Date
  ) {}

  /** `lockPlayer` runs with the sessions locked, and throws when there is no player. */
  execute(
    order: AttendanceOrder,
    lockPlayer: () => Promise<string>
  ): Promise<void> {
    const { groupId, sessionId } = order
    return this.transactions.run(async () => {
      const locked = await this.sessions.lockWithNotStarted({
        groupId,
        sessionId,
      })
      const session = locked.find(({ id }) => id === sessionId)
      if (!session) throw new NotFoundError()
      const player = { groupId, playerId: await lockPlayer() }
      const author = { changedBy: order.changedBy, at: this.now() }

      const registration = await this.change(order, session, player, author)
      if (registration === null) return
      await this.follow(registration, player, sessionId, author)
      const others = locked.filter(
        ({ id, status }) => id !== sessionId && hasNotStarted(status)
      )
      await this.recorder.carryOver(player, others, registration, author)
    })
  }

  /** Answers the new state of the player in the group, or `null` when it stays. */
  private async change(
    { actor, request, ...ref }: AttendanceOrder,
    session: Session,
    playerRef: PlayerRef,
    author: Author
  ): Promise<Registration | null> {
    const found = await this.recorder.find(playerRef, session.id)
    const { answer, registration } = resolveAttendance({
      actor,
      request,
      now: author.at,
      player: found.player,
      session: toAttendanceSession(session),
      otherGoalkeepers: countOtherGoalkeepers(found, session),
    })
    await this.recorder.record(ref, found, answer, author)
    return registration === found.player.registration ? null : registration
  }

  private async follow(
    registration: Registration,
    player: PlayerRef,
    sessionId: string,
    { at }: Author
  ): Promise<void> {
    if (registration === "inactive") return
    await this.registry.saveStatus(player, registration)
    await (registration === "injured"
      ? this.registry.openInjury({ ...player, sessionId, injuredAt: at })
      : this.registry.releaseInjury(player, at))
  }
}
