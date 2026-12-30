import type { AttendancePlayer } from "@meujogo/shared"
import { displayName } from "../players/player-names"

const ORDER = ["confirmed", "queued", null, "injured", "declined"] as const

/** The reader first, then who plays, the queue in its order, and by name within the rest. */
export function sortForList(players: readonly AttendancePlayer[]): AttendancePlayer[] {
  return players.toSorted(
    (one, other) =>
      Number(other.isMe) - Number(one.isMe) ||
      ORDER.indexOf(one.status) - ORDER.indexOf(other.status) ||
      (one.queuePosition ?? Infinity) - (other.queuePosition ?? Infinity) ||
      displayName(one).localeCompare(displayName(other), "pt-BR")
  )
}
