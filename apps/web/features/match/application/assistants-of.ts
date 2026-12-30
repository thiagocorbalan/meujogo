import type { Match, MatchEvent, MatchTeam } from "@meujogo/shared"

/** Who can have given the pass of a goal that still has nobody in it: the teammates on the field. */
export function assistantsOf({ teams }: Pick<Match, "teams">, event: MatchEvent): MatchTeam["players"] {
  if (event.type !== "goal" || event.isPenalty || event.relatedPlayerId !== null) return []
  const team = [teams.a, teams.b].find(({ id }) => id === event.teamId)
  return team?.players.filter(({ id }) => id !== event.playerId) ?? []
}
