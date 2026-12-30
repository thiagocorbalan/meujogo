import { goalkeepersOnField, type GoalkeeperAssignment } from "@meujogo/engines"
import type { MatchTeams } from "../domain/match.js"
import type { SessionConfig } from "../domain/session.js"
import type { Roster } from "./ports/attendance-roster.js"
import type { Participant } from "./ports/match-store.js"

/** Who goes to the field, once each: the teams, and what the goalkeepers change in them. */
export function lineupOf(
  match: MatchTeams,
  { players }: Pick<Roster, "players">,
  assignments: readonly GoalkeeperAssignment[],
  { goalkeeperMode: mode }: Pick<SessionConfig, "goalkeeperMode">
): Participant[] {
  const goalkeepers = goalkeepersOnField({ mode, assignments, match })
  const teamOf = (teamId: string, goalkeeper: GoalkeeperAssignment | null) => {
    const line = players
      .filter(
        ({ id, teamId: of }) => of === teamId && id !== goalkeeper?.playerId
      )
      .map(({ id }) => id)
    if (goalkeeper?.replacementId) line.push(goalkeeper.replacementId)
    return [
      ...(goalkeeper
        ? [
            {
              playerId: goalkeeper.playerId,
              teamId,
              role: "goalkeeper" as const,
            },
          ]
        : []),
      ...line.map((playerId) => ({
        playerId,
        teamId,
        role: "outfield" as const,
      })),
    ]
  }
  return [
    ...teamOf(match.teamAId, goalkeepers.teamA),
    ...teamOf(match.teamBId, goalkeepers.teamB),
  ]
}
