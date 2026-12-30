import type { Match } from "@meujogo/shared"
import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { LoadError } from "../../group-shell/load-error"
import { sessionWith } from "../application/session-with"
import { NightMatches, NightStandings } from "./night"
import type { OpenNight } from "./use-open-match"

type TableTabProps = { match: Match; night: OpenNight }

/** How the night goes, with this match as it is now. */
export function TableTab({ match, night: { data: session, error, refetch } }: TableTabProps) {
  if (!session) {
    if (error || session === null) return <LoadError onRetry={() => void refetch()} />
    return (
      <div role="status" aria-label="Carregando a tabela">
        <Skeleton className="h-56 rounded-xl" />
      </div>
    )
  }
  const shown = sessionWith(session, match)
  return (
    <div className="flex flex-col gap-6">
      <NightStandings {...shown} />
      <NightMatches {...shown} />
    </div>
  )
}
