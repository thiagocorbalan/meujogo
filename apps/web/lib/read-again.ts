import { hashKey, type FetchQueryOptions, type QueryClient, type QueryKey } from "@tanstack/react-query"

/**
 * Reads what is saved from now on, and not what an earlier read brings. A query that nobody watches is not read again
 * by itself, and the end of a read takes away the mark of a change that came during it, so that is looked for here.
 */
export async function readAgain<Read, Data, Key extends QueryKey>(
  client: QueryClient,
  options: FetchQueryOptions<Read, Error, Data, Key>
): Promise<Data> {
  const cache = client.getQueryCache()
  const filter = { queryKey: options.queryKey, exact: true }
  const hash = hashKey(options.queryKey)
  let hasChanged: boolean
  await client.cancelQueries(filter)
  // A query that is already marked does not tell of another change.
  cache.find(filter)?.setState({ isInvalidated: false })
  const stop = cache.subscribe((event) => {
    if (event.type === "updated" && event.action.type === "invalidate" && event.query.queryHash === hash) hasChanged = true
  })
  try {
    for (;;) {
      hasChanged = false
      const data = await client.fetchQuery({ ...options, staleTime: 0 })
      if (!hasChanged) return data
    }
  } catch (error) {
    cache.find(filter)?.invalidate()
    throw error
  } finally {
    stop()
  }
}
