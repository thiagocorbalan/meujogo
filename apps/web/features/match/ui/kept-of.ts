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
  create: (isKept: () => boolean) => Kept
): Kept {
  const queryKey = [kind, accountId, place.slug, place.sessionId, place.matchId]
  const kept = queryClient.getQueryData<Kept>(queryKey)
  if (kept !== undefined) return kept
  const created = create(() => queryClient.getQueryData<unknown>(queryKey) === created)
  queryClient.setQueryDefaults([kind], { gcTime: Infinity })
  queryClient.setQueryData<unknown>(queryKey, created)
  return created
}

/** Of every match of the account. */
export function allKept<Kept>(queryClient: QueryClient, kind: string, accountId: string): Kept[] {
  return queryClient.getQueriesData<Kept>({ queryKey: [kind, accountId] }).flatMap(([, kept]) => (kept === undefined ? [] : [kept]))
}
