import type { Session } from "@meujogo/shared"
import type { NightSquad } from "../../lineup/squad"
import type { AttendanceList } from "../../sessions/attendance-queries"

/** Missing until the two are read. */
export function nightSquadOf(
  session: Session | null | undefined,
  attendance: AttendanceList | undefined
): NightSquad | undefined {
  if (!session || !attendance) return undefined
  const { goalkeeperMode, fieldPlayersPerTeam } = session.config
  return { goalkeeperMode, fieldPlayersPerTeam, players: attendance.players, isRefused: attendance.isRefused ?? false }
}
