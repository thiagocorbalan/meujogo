import { groupDetailSchema } from "@meujogo/shared"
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
