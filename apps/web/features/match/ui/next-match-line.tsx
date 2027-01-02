import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { useQuery } from "@tanstack/react-query"
import { SaveButton } from "../../forms/save-button"
import { nextMatchQuery } from "../../sessions/next-match-queries"
import { gapText } from "../../sessions/next-match-texts"
import type { MatchPlace } from "./match-queries"

/** What comes after the last match that was played, or what is still to be chosen. */
export function NextMatchLine({ place: { slug, sessionId, matchId } }: { place: MatchPlace }) {
  const { data, dataUpdatedAt, errorUpdatedAt, isFetching, refetch } = useQuery(nextMatchQuery(slug, sessionId))
  // The one in the cache can be from before this match ended.
  const text = data?.lastMatchId === matchId ? gapText(data) : null
  // Not `error`, which goes away while it is tried again, and would take the button with it.
  const hasFailed = text === null && errorUpdatedAt > dataUpdatedAt

  return (
    <div className="flex min-h-11 flex-wrap items-center justify-center gap-x-1 text-center text-sm font-medium text-muted-foreground">
      <div role="status" className="min-w-0 wrap-anywhere">
        {text ?? (hasFailed ? "Não deu para ver a próxima partida." : <Loading />)}
      </div>
      {hasFailed ? (
        <SaveButton variant="ghost" className="h-11 px-3 text-sm" isSaving={isFetching} onClick={() => void refetch()}>
          Tentar de novo
        </SaveButton>
      ) : null}
    </div>
  )
}

function Loading() {
  return (
    <>
      <span className="sr-only">Carregando a próxima partida</span>
      <Skeleton aria-hidden="true" className="h-5 w-44" />
    </>
  )
}
