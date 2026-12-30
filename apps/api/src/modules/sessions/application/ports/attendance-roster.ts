import type { AttendancePlayer } from "../../domain/attendance.js"
import type { SessionRef } from "../session-ref.js"

export const ROSTER_READER = Symbol("RosterReader")

export interface RosterPlayer extends AttendancePlayer {
  readonly id: string
  readonly userId: string | null
  readonly name: string
  readonly nickname: string | null
  readonly avatarKey: string | null
  readonly type: "regular" | "guest"
  readonly elo: number
  /** Only its order matters: it may have gaps. */
  readonly queuePosition: number | null
}

export interface RosterTeam {
  readonly id: string
  readonly name: string
  readonly colorName: string
  readonly colorHex: string
  /** From 1. */
  readonly position: number
  /** How many had finished when the queue formed the team. `null` in a drawn one. */
  readonly matchesBeforeCreation: number | null
}

export interface Roster {
  /** Every player of the group, by name. */
  readonly players: readonly RosterPlayer[]
  /** In the order of the session. */
  readonly teams: readonly RosterTeam[]
}

export interface RosterReader {
  read(ref: SessionRef): Promise<Roster>
}
