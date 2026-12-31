import { NotFoundError } from "../../../kernel/domain-error.js"
import type {
  LiveUpdates,
  SessionChange,
} from "../../../kernel/live-updates.js"
import type { OpenGames } from "../../../kernel/open-games.js"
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
import { listOnField } from "./on-field.js"
import type { MatchReader } from "./ports/match-store.js"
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
    private readonly matches: MatchReader,
    private readonly now: () => Date,
    private readonly updates: LiveUpdates,
    private readonly openGames: OpenGames
  ) {}

  /** `lockPlayer` runs with the sessions locked, and throws when there is no player. */
  async execute(
    order: AttendanceOrder,
    lockPlayer: () => Promise<string>
  ): Promise<void> {
    const { groupId, sessionId } = order
    const { changes, registration } = await this.transactions.run(async () => {
      const locked = await this.sessions.lockWithNotStarted({
        groupId,
        sessionId,
      })
      const session = locked.find(({ id }) => id === sessionId)
      if (!session) throw new NotFoundError()
      const player = { groupId, playerId: await lockPlayer() }
      const author = { changedBy: order.changedBy, at: this.now() }

      const changed = await this.change(order, session, player, author)
      if (changed.registration !== null) {
        const others = locked.filter(({ id }) => id !== sessionId)
        await this.carryOver(changed.registration, player, others, author)
        await this.follow(changed.registration, player, sessionId, author)
      }
      return changed
    })
    if (registration !== null) this.openGames.playersChanged(groupId)
    else if (changes.length > 0) {
      this.updates.publish({ groupId, sessionId, changes })
    }
  }

  /** The new state of the player in the group is `null` when it stays. */
  private async change(
    { actor, request, ...ref }: AttendanceOrder,
    session: Session,
    playerRef: PlayerRef,
    author: Author
  ): Promise<
    Pick<SessionChange, "changes"> & {
      readonly registration: Registration | null
    }
  > {
    const found = await this.recorder.find(playerRef, session.id)
    const playerIdsOnField = await listOnField(
      this.matches,
      ref,
      await this.matches.listMatches(ref)
    )
    const { answer, registration } = resolveAttendance({
      actor,
      request,
      now: author.at,
      player: found.player,
      session: toAttendanceSession(session),
      otherGoalkeepers: countOtherGoalkeepers(found, session),
      isOnField: playerIdsOnField.includes(playerRef.playerId),
    })
    const changes = await this.recorder.record(
      ref,
      found,
      { answer, registration },
      author
    )
    const isKept = registration === found.player.registration
    return { changes, registration: isKept ? null : registration }
  }

  private carryOver(
    registration: Registration,
    player: PlayerRef,
    others: readonly Session[],
    author: Author
  ): Promise<SessionChange[]> {
    const notStarted = others.filter(({ status }) => hasNotStarted(status))
    return this.recorder.carryOver(player, notStarted, registration, author)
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
