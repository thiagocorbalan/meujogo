import type { SessionTeam, TeamStanding } from "@meujogo/shared"
import { SectionTitle } from "@meujogo/ui/components/mj/list"
import { StandingsTable, type StandingsTeam } from "@meujogo/ui/components/mj/standings-table"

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

export function StandingsSection({ rows }: { rows: readonly StandingsTeam[] }) {
  return (
    <section className="flex flex-col gap-2">
      <SectionTitle title="Classificação" />
      <StandingsTable label="Classificação" teams={rows} />
    </section>
  )
}
