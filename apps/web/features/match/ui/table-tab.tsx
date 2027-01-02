import type { GroupRole, Match } from "@meujogo/shared"
import { NightMatches, NightStandings } from "../../sessions/night"
import { sessionWith } from "../application/session-with"
import { NightPending } from "./night-pending"
import type { OpenNight } from "./use-open-match"

type TableTabProps = { slug: string; role: GroupRole; match: Match; night: OpenNight }

/** How the night goes, with this match as it is now. */
export function TableTab({ slug, role, match, night }: TableTabProps) {
  const session = night.data
  if (!session) return <NightPending night={night} label="Carregando a tabela" />
  const shown = sessionWith(session, match)
  return (
    <div className="flex flex-col gap-6">
      <NightStandings {...shown} />
      <NightMatches slug={slug} role={role} {...shown} openMatchId={match.id} />
    </div>
  )
}
