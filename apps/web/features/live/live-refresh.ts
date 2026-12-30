import { hashKey, type QueryClient, type QueryKey } from "@tanstack/react-query"
import { groupQuery } from "../group-shell/group-queries"

const BURST_MS = 300

export interface LiveRefresh {
  /** Reads these again soon, each one once however many times it is asked for meanwhile. */
  request(queryKeys: QueryKey[]): void
  /** Reads nothing more, and leaves what was still to be read to whichever screen uses it next. */
  stop(): void
}

export function createLiveRefresh(client: QueryClient, slug: string): LiveRefresh {
  const pending = new Map<string, QueryKey>()
  let timer: number | undefined

  function request(queryKeys: QueryKey[]): void {
    for (const queryKey of queryKeys) pending.set(hashKey(queryKey), queryKey)
    if (pending.size > 0) timer ??= window.setTimeout(flush, BURST_MS)
  }

  function flush(): void {
    timer = undefined
    const queryKeys = [...pending.values()]
    pending.clear()
    // The answer of the write goes to the screen, and could be older than what is read before it.
    const mustWait = isWriting(client, slug) ? () => true : (queryKey: QueryKey) => isFirstRead(client, queryKey)
    for (const queryKey of queryKeys) {
      if (!mustWait(queryKey)) void client.invalidateQueries({ queryKey })
    }
    request(queryKeys.filter(mustWait))
  }

  function stop(): void {
    window.clearTimeout(timer)
    for (const queryKey of pending.values()) void client.invalidateQueries({ queryKey, refetchType: "none" })
    pending.clear()
  }

  return { request, stop }
}

/** The key of every write inside the group starts with the one of the group. */
function isWriting(client: QueryClient, slug: string): boolean {
  return client.isMutating({ mutationKey: groupQuery(slug).queryKey }) > 0
}

/** Without data, a read that has already started is not replaced by a newer one, and can be from before the change. */
function isFirstRead(client: QueryClient, queryKey: QueryKey): boolean {
  return client.isFetching({ queryKey, predicate: ({ state }) => state.data === undefined }) > 0
}
