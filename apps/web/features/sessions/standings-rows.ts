import type { SessionResult, SessionTeam, TeamStanding } from "@meujogo/shared"
import type { StandingsTeam } from "@meujogo/ui/components/mj/standings-table"

/** Best first, as `StandingsTable` takes them. */
export function standingsRows(
  teams: readonly SessionTeam[],
  standings: readonly Omit<TeamStanding, "goalsFor" | "goalsAgainst">[],
  champions: readonly string[]
): StandingsTeam[] {
  return standings.flatMap(({ teamId, matches, ...standing }) => {
    const team = teams.find(({ id }) => id === teamId)
    if (!team) return []
    return [
      {
        ...standing,
        id: teamId,
        hex: team.colorHex,
        name: team.colorName,
        leader: champions.includes(teamId),
        played: matches,
      },
    ]
  })
}

export function championsOf(teams: readonly SessionTeam[], { champions }: Pick<SessionResult, "champions">): SessionTeam[] {
  return champions.flatMap((championId) => teams.filter(({ id }) => id === championId))
}
