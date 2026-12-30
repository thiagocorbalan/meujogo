import type { AttendanceStatus } from "../../domain/attendance.js"
import type { SessionRef } from "../session-ref.js"

export const ATTENDANCE_WRITER = Symbol("AttendanceWriter")

export interface PlayerInSession extends SessionRef {
  readonly playerId: string
}

export interface SavedAnswer {
  readonly status: AttendanceStatus
  /** Only of who is `queued`. */
  readonly queuePosition: number | null
  readonly changedBy: string
}

/** Every write needs the lock of the session. */
export interface AttendanceWriter {
  saveAnswer(ref: PlayerInSession, answer: SavedAnswer): Promise<void>
  /** Also takes the player out of the goals, as goalkeeper or replacement. */
  eraseAnswer(ref: PlayerInSession): Promise<void>
  joinTeam(ref: PlayerInSession, teamId: string, at: Date): Promise<void>
  leaveTeam(ref: PlayerInSession, at: Date): Promise<void>
}
