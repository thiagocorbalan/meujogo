import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { SaveButton } from "../../forms/save-button"
import { nextMatchQuery } from "../../sessions/next-match-queries"
import { gapText } from "../../sessions/next-match-texts"
import type { MatchPlace } from "./match-queries"

/**
 * What comes after the last match that was played, or what is still to be chosen. One for each way that the match
 * ended: what was read before this one showed up is from before that end.
 */
export function NextMatchLine({ place: { slug, sessionId, matchId } }: { place: MatchPlace }) {
  const queryClient = useQueryClient()
  const query = nextMatchQuery(slug, sessionId)
  const [old] = useState(() => queryClient.getQueryData(query.queryKey))
  const { data, dataUpdatedAt, errorUpdatedAt, isFetching, refetch } = useQuery({ ...query, refetchOnMount: false })
  const text = data && data !== old && data.lastMatchId === matchId ? gapText(data) : null
  // Not `error`, which goes away while it is tried again, and would take the button with it.
  const hasFailed = text === null && errorUpdatedAt > dataUpdatedAt
  const lineRef = useRef<HTMLDivElement>(null)
  const isRetryFocused = useRef(false)

  // Not the read of the mount, which would take the answer of one that was already on its way.
  useEffect(() => void refetch(), [refetch])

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
