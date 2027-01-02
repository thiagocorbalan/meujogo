import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { SaveButton } from "../../forms/save-button"
import { nextMatchQuery, type TimedNextMatch } from "../../sessions/next-match-queries"
import { gapText } from "../../sessions/next-match-texts"
import type { MatchPlace } from "./match-queries"

/**
 * What comes after the last match that was played, or what is still to be chosen. One for each way that the match
 * ended: what was read before this one showed up is from before that end.
 */
export function NextMatchLine({ place: { slug, sessionId, matchId } }: { place: MatchPlace }) {
  const queryClient = useQueryClient()
  /** What was kept once no read from before this line was on its way. */
  const [before, setBefore] = useState<{ data: TimedNextMatch | undefined } | null>(null)
  const { data, dataUpdatedAt, errorUpdatedAt, isFetching, refetch } = useQuery({
    ...nextMatchQuery(slug, sessionId),
    enabled: before !== null,
  })
  const text = before && data && data !== before.data && data.lastMatchId === matchId ? gapText(data) : null
  // Not `error`, which goes away while it is tried again, and would take the button with it.
  const hasFailed = text === null && errorUpdatedAt > dataUpdatedAt
  const lineRef = useRef<HTMLDivElement>(null)
  const isRetryFocused = useRef(false)

  useEffect(() => {
    const { queryKey } = nextMatchQuery(slug, sessionId)
    // Without anything kept, a new read would take the answer of the one that is on its way.
    void queryClient.cancelQueries({ queryKey, exact: true }).then(() => setBefore({ data: queryClient.getQueryData(queryKey) }))
  }, [queryClient, slug, sessionId])

  useLayoutEffect(() => {
    if (hasFailed || !isRetryFocused.current) return
    isRetryFocused.current = false
    lineRef.current?.focus({ preventScroll: true })
  }, [hasFailed])

  return (
    <div className="flex min-h-11 flex-wrap items-center justify-center gap-x-1 text-center text-sm font-medium text-muted-foreground">
      <div ref={lineRef} role="status" tabIndex={-1} className="min-w-0 wrap-anywhere outline-none">
        {text ?? (hasFailed ? "Não deu para ver a próxima partida." : <Loading />)}
      </div>
      {hasFailed ? (
        <SaveButton
          variant="ghost"
          className="h-11 px-3 text-sm"
          isSaving={isFetching}
          onFocus={() => (isRetryFocused.current = true)}
          onBlur={() => (isRetryFocused.current = false)}
          onClick={() => void refetch()}
        >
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
