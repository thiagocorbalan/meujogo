import type { Squad } from "@meujogo/engines"
import type { AttendancePlayer, Match, Session } from "@meujogo/shared"

/** Everybody of the group, as the session last gave them. */
export type NightSquad = {
  readonly goalkeeperMode: Session["config"]["goalkeeperMode"]
  readonly fieldPlayersPerTeam: Session["config"]["fieldPlayersPerTeam"]
  readonly players: readonly AttendancePlayer[]
  /** They only name who already came in, and nobody else is offered. */
  readonly isRefused?: boolean
}

/** The squad as the engines read it. */
export function squadOf(
  { goalkeeperMode, players }: Pick<NightSquad, "goalkeeperMode" | "players">,
  { reservedGoalkeeperIds }: Pick<Match, "reservedGoalkeeperIds">
): Squad {
  return {
    goalkeeperMode,
    reservedGoalkeeperIds,
    players: players.map(({ id, status, teamId, position, isActive }) => ({
      playerId: id,
      status: isActive ? status : "inactive",
      teamId,
      position,
    })),
  }
}
