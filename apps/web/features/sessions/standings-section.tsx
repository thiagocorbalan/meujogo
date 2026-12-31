import { SectionTitle } from "@meujogo/ui/components/mj/list"
import { StandingsTable, type StandingsTeam } from "@meujogo/ui/components/mj/standings-table"

export function StandingsSection({ rows }: { rows: readonly StandingsTeam[] }) {
  return (
    <section className="flex flex-col gap-2">
      <SectionTitle title="Classificação" />
      <StandingsTable label="Classificação" teams={rows} />
    </section>
  )
}
