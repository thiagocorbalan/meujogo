import { goalkeepersOnField, type GoalkeeperAssignment } from "@meujogo/engines"
import type { MatchTeams } from "../domain/match.js"
import type { SessionConfig } from "../domain/session.js"
import type { Roster } from "./ports/attendance-roster.js"
import type { Participant } from "./ports/match-store.js"

type Players = Pick<Roster, "players">

/** Who goes to the field, once each: the teams, and what the goalkeepers change in them. */
export function lineupOf(
  match: MatchTeams,
  roster: Players,
  assignments: readonly GoalkeeperAssignment[],
  { goalkeeperMode: mode }: Pick<SessionConfig, "goalkeeperMode">
): Participant[] {
  const { teamA, teamB } = goalkeepersOnField({ mode, assignments, match })
  return [
    ...teamLineup(match.teamAId, teamA, roster),
    ...teamLineup(match.teamBId, teamB, roster),
  ]
}

function teamLineup(
  teamId: string,
  goalkeeper: GoalkeeperAssignment | null,
  { players }: Players
): Participant[] {
  const teamPlayerIds = players
    .filter((player) => player.teamId === teamId)
    .map(({ id }) => id)
  const outfieldIds = teamPlayerIds.filter((id) => id !== goalkeeper?.playerId)
  if (goalkeeper?.replacementId) outfieldIds.push(goalkeeper.replacementId)

  const outfield = outfieldIds.map((playerId) => ({
    playerId,
    teamId,
    role: "outfield" as const,
  }))
  if (!goalkeeper) return outfield
  const { playerId } = goalkeeper
  return [{ playerId, teamId, role: "goalkeeper" }, ...outfield]
}
