import type { FieldTeams, SessionPlayer } from "@meujogo/engines"
import { isGoalkeeper } from "../domain/attendance.js"
import type { SessionConfig } from "../domain/session.js"
import type { RosterPlayer } from "./ports/attendance-roster.js"

/** Where each player of the group is while `match` is on the field. */
export function sessionPlayersOf(
  players: readonly RosterPlayer[],
  config: Pick<SessionConfig, "goalkeeperMode">,
  match: FieldTeams | null
): SessionPlayer[] {
  const onField = match ? [match.teamAId, match.teamBId] : []
  return players.map((player) => {
    const { id, teamId } = player
    if (player.registration !== "active")
      return { id, situation: "unavailable" }
    if (teamId !== null) {
      return onField.includes(teamId)
        ? { id, situation: "on_field", teamId }
        : { id, situation: "waiting_team" }
    }
    return { id, situation: situationWithoutTeam(player, config) }
  })
}

function situationWithoutTeam(
  player: RosterPlayer,
  config: Pick<SessionConfig, "goalkeeperMode">
): "available_goalkeeper" | "queue" | "unavailable" {
  if (isGoalkeeper(player, config)) {
    return player.answer === "confirmed"
      ? "available_goalkeeper"
      : "unavailable"
  }
  return player.answer === "queued" ? "queue" : "unavailable"
}
