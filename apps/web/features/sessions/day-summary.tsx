import type { ReactNode } from "react"
import type { Session, SessionResult } from "@meujogo/shared"
import { EloChangeRow } from "@meujogo/ui/components/mj/elo-change-row"
import { ListGroup } from "@meujogo/ui/components/mj/list"
import { DayLists } from "./day-lists"
import { playerRowOf } from "./player-row-of"
import { SessionDetails } from "./session-details"
import { standingsRows } from "./standings-rows"
import { StandingsSection } from "./standings-section"
import { WhenAndWhere } from "./when-and-where"

type DaySummaryProps = { slug: string; session: Session; result: SessionResult; championPhoto: ReactNode }

export function DaySummary({ slug, session, result: { standings, champions, elo }, championPhoto }: DaySummaryProps) {
  return (
    <>
      <StandingsSection rows={standingsRows(session.teams, standings, champions)} />
      <DayLists slug={slug} session={session} championPhoto={championPhoto} />
      {elo.length > 0 ? (
        <ListGroup title="Variação de ELO">
          {elo.map(({ before, after, delta, ...player }) => (
            <EloChangeRow key={player.id} {...playerRowOf(player)} before={before} after={after} delta={delta} />
          ))}
        </ListGroup>
      ) : null}
      <WhenAndWhere session={session} />
      <SessionDetails session={session} isCollapsed />
    </>
  )
}
