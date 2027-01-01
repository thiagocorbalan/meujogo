import type { QueryClient } from "@tanstack/react-query"
import type { MatchPlace } from "./match-queries"

type KeptKey = { kind: string; place: MatchPlace; accountId: string }

/**
 * One of each kind for a match and an account, which outlives the screen of the match. It stays among the queries
 * because those are thrown away when another account signs in, and `isKept` tells whether it was.
 */
export function keptOf<Kept>(
  queryClient: QueryClient,
  { kind, place, accountId }: KeptKey,
  create: (isKept: () => boolean) => Kept,
  /** Runs when it is thrown away. */
  close?: (kept: Kept) => void
): Kept {
  const queryKey = keyOf({ kind, place, accountId })
  const kept = queryClient.getQueryData<Kept>(queryKey)
  if (kept !== undefined) return kept
  const created = create(() => queryClient.getQueryData<unknown>(queryKey) === created)
  queryClient.setQueryDefaults([kind], { gcTime: Infinity })
  queryClient.setQueryData<unknown>(queryKey, created)
  if (close) {
    const stop = queryClient.getQueryCache().subscribe(({ type, query }) => {
      if (type !== "removed" || query.state.data !== created) return
      stop()
      close(created)
    })
  }
  return created
}

/** The one that there already is. */
export function foundOf<Kept>(queryClient: QueryClient, key: KeptKey): Kept | undefined {
  return queryClient.getQueryData<Kept>(keyOf(key))
}

function keyOf({ kind, place, accountId }: KeptKey) {
  return [kind, accountId, place.slug, place.sessionId, place.matchId]
}

/** Of every match of the account. */
export function allKept<Kept>(queryClient: QueryClient, kind: string, accountId: string): Kept[] {
  return queryClient.getQueriesData<Kept>({ queryKey: [kind, accountId] }).flatMap(([, kept]) => (kept === undefined ? [] : [kept]))
}
