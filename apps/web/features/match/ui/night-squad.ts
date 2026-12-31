import type { AttendanceResponse, Session } from "@meujogo/shared"
import type { NightSquad } from "../application/squad"

/** Missing until the two are read. */
export function nightSquadOf(
  session: Session | null | undefined,
  attendance: AttendanceResponse | undefined
): NightSquad | undefined {
  if (!session || !attendance) return undefined
  return { goalkeeperMode: session.config.goalkeeperMode, players: attendance.players }
}
