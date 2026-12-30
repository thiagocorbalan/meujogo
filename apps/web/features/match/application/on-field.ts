import type { Match, MatchEvent, MatchTeam } from "@meujogo/shared"

type Field = Pick<Match, "teams">

export function teamsOf({ teams }: Field): [MatchTeam, MatchTeam] {
  return [teams.a, teams.b]
}

export function teamOfPlayer(field: Field, playerId: string): MatchTeam | undefined {
  return teamsOf(field).find(({ players }) => players.some(({ id }) => id === playerId))
}

/** Who can have given the pass of a goal: the teammates of who scored. */
export function assistantsOf(field: Field, { teamId, playerId }: Pick<MatchEvent, "teamId" | "playerId">): MatchTeam["players"] {
  const team = teamsOf(field).find(({ id }) => id === teamId)
  return team?.players.filter(({ id }) => id !== playerId) ?? []
}

/** Without one, a save counts for nobody. */
export function hasGoalkeeperAgainst(field: Field, kickerId: string): boolean {
  const team = teamOfPlayer(field, kickerId)
  const other = teamsOf(field).find((one) => one !== team)
  return other?.players.some(({ role }) => role === "goalkeeper") ?? false
}
