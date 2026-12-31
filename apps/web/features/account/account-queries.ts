import { accountSchema, type Account } from "@meujogo/shared"
import { queryOptions, type QueryClient } from "@tanstack/react-query"
import { apiGet } from "../../lib/api-client"
import { ACCESS_QUERY_KEY, apiQueryDefaults } from "../../lib/query-client"
import { AccountChangedError } from "../../lib/account-errors"

/** What the API knows of the account on the screen, never of another one that signed in on another tab. */
export function accountQuery(accountId: string) {
  return queryOptions({
    queryKey: ["account", accountId],
    queryFn: async ({ client }) => {
      const account = await apiGet("/me/account", accountSchema)
      if (account.id === accountId) return account
      // Not awaited: the new access throws this query away, and it has to answer before that.
      void client.invalidateQueries({ queryKey: ACCESS_QUERY_KEY })
      throw new AccountChangedError(null)
    },
    ...apiQueryDefaults,
    // The players and the groups change on other screens, and by the hand of other people.
    staleTime: 0,
  })
}

/** Reads the account now, and not through a read that started before what changed it. */
export async function rereadAccount(client: QueryClient, accountId: string): Promise<Account> {
  const query = accountQuery(accountId)
  await client.cancelQueries({ queryKey: query.queryKey })
  return client.fetchQuery({ ...query, retry: false })
}
