import type { Match, MatchEvent, MatchTeam } from "@meujogo/shared"

type Field = Pick<Match, "teams">

export function teamsOf({ teams }: Field): [MatchTeam, MatchTeam] {
  return [teams.a, teams.b]
}

/** The match with who was on the field in that second or, when nobody knows it, with everybody who played. */
export function matchAt<Shown extends Pick<Match, "teams" | "participations" | "people">>(
  match: Shown,
  minuteS: MatchEvent["minuteS"]
): Shown {
  const { teams, participations, people } = match
  const stays = participations
    .filter(({ enteredAtS, leftAtS }) => minuteS === null || (enteredAtS <= minuteS && minuteS <= (leftAtS ?? Infinity)))
    .toSorted((one, other) => one.enteredAtS - other.enteredAtS)
  // Who left and came back, or went to the goal, is where they were last.
  const lastStays = new Map(stays.map((stay) => [stay.playerId, stay]))
  const withWhoPlayed = (team: MatchTeam): MatchTeam => {
    const players = people.flatMap((player) => {
      const stay = lastStays.get(player.id)
      return stay?.teamId === team.id ? [{ ...player, role: stay.role }] : []
    })
    return {
      ...team,
      players: [...players.filter(({ role }) => role === "goalkeeper"), ...players.filter(({ role }) => role === "outfield")],
    }
  }
  return { ...match, teams: { a: withWhoPlayed(teams.a), b: withWhoPlayed(teams.b) } }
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
