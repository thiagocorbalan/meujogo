import { carryOver, leavesTeam, type Answer } from "../domain/attendance.js"
import type { Session } from "../domain/session.js"
import type {
  Roster,
  RosterPlayer,
  RosterReader,
} from "./ports/attendance-roster.js"
import type { AttendanceWriter } from "./ports/attendance-writer.js"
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

/** Writes in sessions that are already locked. */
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
  ): Promise<void> {
    if (answer === player.answer) return
    const ref = { groupId, sessionId, playerId: player.id }
    if (leavesTeam(player, answer)) await this.writer.leaveTeam(ref, at)
    if (answer === null) return this.writer.eraseAnswer(ref)
    const queuePosition =
      answer === "queued" ? endOfQueue(roster.players) : null
    await this.writer.saveAnswer(ref, {
      status: answer,
      queuePosition,
      changedBy,
    })
  }

  async carryOver(
    ref: PlayerRef,
    sessions: readonly Session[],
    registration: RosterPlayer["registration"],
    author: Author
  ): Promise<void> {
    for (const session of sessions) {
      const found = await this.find(ref, session.id)
      const answer = carryOver(registration, {
        player: found.player,
        session: toAttendanceSession(session),
        otherGoalkeepers: countOtherGoalkeepers(found, session),
      })
      await this.record(
        { groupId: ref.groupId, sessionId: session.id },
        found,
        answer,
        author
      )
    }
  }
}

export function countOtherGoalkeepers(
  { player, roster }: PlayerInRoster,
  { config }: Session
): number {
  const others = roster.players.filter(({ id }) => id !== player.id)
  return countGoalkeepers(others, config)
}
