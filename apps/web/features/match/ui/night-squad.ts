import type { AttendanceResponse, Session } from "@meujogo/shared"
import type { NightSquad } from "../../lineup/squad"

/** Missing until the two are read. */
export function nightSquadOf(
  session: Session | null | undefined,
  attendance: AttendanceResponse | undefined
): NightSquad | undefined {
  if (!session || !attendance) return undefined
  const { goalkeeperMode, fieldPlayersPerTeam } = session.config
  return { goalkeeperMode, fieldPlayersPerTeam, players: attendance.players }
}
