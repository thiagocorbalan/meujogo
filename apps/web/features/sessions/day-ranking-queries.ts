import { dayRankingSchema } from "@meujogo/shared"
import { queryOptions, useQuery } from "@tanstack/react-query"
import { apiGet } from "../../lib/api-client"
import { apiQueryDefaults } from "../../lib/query-client"
import { dayRankingKey } from "./session-keys"
import { sessionPathOf, sessionQuery } from "./session-queries"
import { resultOf } from "./session-status"

/** Who did what in a session that is closed. */
export function dayRankingQuery(slug: string, id: string) {
  return queryOptions({
    queryKey: dayRankingKey(slug, id),
    queryFn: () => apiGet(`${sessionPathOf(slug, id)}/ranking`, dayRankingSchema),
    ...apiQueryDefaults,
    // Off by default for `networkMode: "always"`.
    refetchOnReconnect: true,
  })
}

/** Whether the session of this screen shows its ranking, which has a top of its own. Only looks at what was read. */
export function useShowsDayRanking(slug: string, sessionId: string | undefined): boolean {
  const { data: session } = useQuery({ ...sessionQuery(slug, sessionId ?? ""), enabled: false })
  return session ? resultOf(session) !== null : false
}
