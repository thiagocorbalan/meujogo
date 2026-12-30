import type {
  LiveSubject,
  SessionChange,
} from "../../../kernel/live-updates.js"
import { carryOver, leavesTeam, type Answer } from "../domain/attendance.js"
import type { Session } from "../domain/session.js"
import type {
  Roster,
  RosterPlayer,
  RosterReader,
} from "./ports/attendance-roster.js"
import type {
  AttendanceWriter,
  PlayerInSession,
} from "./ports/attendance-writer.js"
import type { PlayerRef } from "./ports/player-registry.js"
import {
  countGoalkeepers,
  endOfQueue,
  toAttendanceSession,
} from "./session-roster.js"

export interface Author {
  readonly changedBy: string
  readonly at: Date
}

export interface PlayerInRoster {
  readonly player: RosterPlayer
  readonly roster: Roster
}

/** Writes in sessions that are already locked, and answers what changed for who follows them. */
export class AttendanceRecorder {
  constructor(
    private readonly rosters: RosterReader,
    private readonly writer: AttendanceWriter
  ) {}

  async find(
    { groupId, playerId }: PlayerRef,
    sessionId: string
  ): Promise<PlayerInRoster> {
    const roster = await this.rosters.read({ groupId, sessionId })
    const player = roster.players.find(({ id }) => id === playerId)
    if (!player) throw new Error("Locked player is not in the group")
    return { player, roster }
  }

  async record(
    { groupId, sessionId }: { groupId: string; sessionId: string },
    { player, roster }: PlayerInRoster,
    answer: Answer,
    { changedBy, at }: Author
  ): Promise<readonly LiveSubject[]> {
    if (answer === player.answer) return []
    const ref = { groupId, sessionId, playerId: player.id }
    const isLeaving = leavesTeam(player, answer)
    if (isLeaving) await this.writer.leaveTeam(ref, at)
    await this.save(ref, answer, roster, changedBy)
    return isLeaving ? ["attendance", "teams"] : ["attendance"]
  }

  /**
   * Call it before saving the registration: a new one shows in every session,
   * even where the answer stays.
   */
  async carryOver(
    ref: PlayerRef,
    sessions: readonly Session[],
    registration: RosterPlayer["registration"],
    author: Author
  ): Promise<SessionChange[]> {
    const changed: SessionChange[] = []
    for (const session of sessions) {
      const found = await this.find(ref, session.id)
      const answer = carryOver(registration, {
        player: found.player,
        session: toAttendanceSession(session),
        otherGoalkeepers: countOtherGoalkeepers(found, session),
      })
      const sessionRef = { groupId: ref.groupId, sessionId: session.id }
      const recorded = await this.record(sessionRef, found, answer, author)
      const changes =
        registration === found.player.registration
          ? recorded
          : withAttendance(recorded)
      if (changes.length > 0) changed.push({ ...sessionRef, changes })
    }
    return changed
  }

  private async save(
    ref: PlayerInSession,
    answer: Answer,
    roster: Roster,
    changedBy: string
  ): Promise<void> {
    if (answer === null) return this.writer.eraseAnswer(ref)
    const queuePosition =
      answer === "queued" ? endOfQueue(roster.players) : null
    await this.writer.saveAnswer(ref, {
      status: answer,
      queuePosition,
      changedBy,
    })
  }
}

/** The registration shows in the list of the session. */
export function withAttendance(
  changes: readonly LiveSubject[]
): readonly LiveSubject[] {
  return changes.includes("attendance") ? changes : ["attendance", ...changes]
}

export function countOtherGoalkeepers(
  { player, roster }: PlayerInRoster,
  { config }: Session
): number {
  const others = roster.players.filter(({ id }) => id !== player.id)
  return countGoalkeepers(others, config)
}
