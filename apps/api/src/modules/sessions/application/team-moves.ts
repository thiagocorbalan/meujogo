import { isGoalkeeper } from "../domain/attendance.js"
import type { Session } from "../domain/session.js"
import type { Author } from "./attendance-recorder.js"
import type { RosterPlayer } from "./ports/attendance-roster.js"
import type { AttendanceWriter } from "./ports/attendance-writer.js"
import type { SessionRef } from "./session-ref.js"

/** Between the queue and the teams of a session that is locked. */
export class TeamMoves {
  constructor(private readonly writer: AttendanceWriter) {}

  async enter(
    { groupId, sessionId }: SessionRef,
    teamId: string,
    playerIds: readonly string[],
    { changedBy, at }: Author
  ): Promise<void> {
    for (const playerId of playerIds) {
      const ref = { groupId, sessionId, playerId }
      await this.writer.saveAnswer(ref, {
        status: "confirmed",
        queuePosition: null,
        changedBy,
      })
      await this.writer.joinTeam(ref, teamId, at)
    }
  }

  /** In the order they take the places of the queue, from `firstPlace` on. */
  async leaveForQueue(
    { groupId, sessionId }: SessionRef,
    players: readonly RosterPlayer[],
    firstPlace: number,
    { config }: Pick<Session, "config">,
    { changedBy, at }: Author
  ): Promise<void> {
    for (const [index, player] of players.entries()) {
      const ref = { groupId, sessionId, playerId: player.id }
      await this.writer.leaveTeam(ref, at)
      // The queue is only of outfield players.
      const answer = isGoalkeeper(player, config)
        ? { status: "confirmed" as const, queuePosition: null }
        : { status: "queued" as const, queuePosition: firstPlace + index }
      await this.writer.saveAnswer(ref, { ...answer, changedBy })
    }
  }
}
