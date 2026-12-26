import { groupDetailSchema, playerListSchema } from "@meujogo/shared"
import { queryOptions } from "@tanstack/react-query"
import { apiGet } from "../../lib/api-client"
import { apiQueryDefaults } from "../../lib/query-client"

export function groupQuery(slug: string) {
  return queryOptions({
    queryKey: ["groups", slug],
    queryFn: () => apiGet(`/groups/${slug}`, groupDetailSchema),
    ...apiQueryDefaults,
  })
}

/** The schema drops the playing attributes that the API adds for an admin. */
export function activePlayersQuery(slug: string) {
  return queryOptions({
    queryKey: ["groups", slug, "players", { status: "active" }],
    queryFn: async () => (await apiGet(`/groups/${slug}/players?status=active`, playerListSchema)).players,
    ...apiQueryDefaults,
  })
}
