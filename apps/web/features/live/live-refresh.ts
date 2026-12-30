import { hashKey, type QueryClient, type QueryKey } from "@tanstack/react-query"
import { groupQuery } from "../group-shell/group-queries"
import type { AccessAnswer } from "./live-access"
import { createRetryWait } from "./retry-wait"

const BURST_MS = 300

interface LiveRefreshOptions {
  client: QueryClient
  slug: string
  /** Asked before each burst of reads, and again later when the answer is not known. */
  confirmAccount: () => Promise<AccessAnswer>
  onDenied: () => void
  /** After each burst of reads, with the answers already in the cache. */
  onRead: () => void
}

export interface LiveRefresh {
  /** Reads these again soon, each one once however many times it is asked for meanwhile. */
  request(queryKeys: QueryKey[]): void
  /** The same, for when the API is known to answer again: a login that could not be read does not wait for its next try. */
  resume(queryKeys: QueryKey[]): void
  /** Reads nothing more, and leaves what was still to be read to whichever screen uses it next. */
  stop(): void
}

export function createLiveRefresh({ client, slug, confirmAccount, onDenied, onRead }: LiveRefreshOptions): LiveRefresh {
  const pending = new Map<string, QueryKey>()
  const retryWait = createRetryWait(() => {
    isWaitingToRetry = false
    void flush()
  })
  let burstTimer: number | undefined
  /** From the first request until the reads that it led to start. */
  let isScheduled = false
  let isWaitingToRetry = false
  let isStopped = false

  function request(queryKeys: QueryKey[]): void {
    for (const queryKey of queryKeys) pending.set(hashKey(queryKey), queryKey)
    if (!isScheduled) scheduleNext()
  }

  function resume(queryKeys: QueryKey[]): void {
    retryWait.reset()
    if (isWaitingToRetry) {
      retryWait.cancel()
      isWaitingToRetry = false
      isScheduled = false
    }
    request(queryKeys)
  }

  function scheduleNext(): void {
    isScheduled = pending.size > 0
    if (isScheduled) burstTimer = window.setTimeout(() => void flush(), BURST_MS)
  }

  async function flush(): Promise<void> {
    if (readyToRead().length === 0) return scheduleNext()
    const answer = await confirmAccount()
    if (isStopped) return
    if (answer === "denied") return onDenied()
    if (answer !== "allowed") {
      isWaitingToRetry = true
      return retryWait.start()
    }
    retryWait.reset()
    void read(readyToRead())
    scheduleNext()
  }

  async function read(ready: [string, QueryKey][]): Promise<void> {
    for (const [hash] of ready) pending.delete(hash)
    await Promise.all(ready.map(([, queryKey]) => client.invalidateQueries({ queryKey })))
    if (!isStopped && ready.length > 0) onRead()
  }

  function readyToRead(): [string, QueryKey][] {
    // The answer of the write goes to the screen, and could be older than what is read before it.
    if (isWriting(client, slug)) return []
    return [...pending].filter(([, queryKey]) => !isFirstRead(client, queryKey))
  }

  function stop(): void {
    isStopped = true
    window.clearTimeout(burstTimer)
    retryWait.cancel()
    for (const queryKey of pending.values()) void client.invalidateQueries({ queryKey, refetchType: "none" })
    pending.clear()
  }

  return { request, resume, stop }
}

/**
 * Sees only the mutations, whose keys start with the one of the group. The events and the clock of a match are sent
 * without one, and `storeMatch` keeps their answers in order with the reads.
 */
function isWriting(client: QueryClient, slug: string): boolean {
  return client.isMutating({ mutationKey: groupQuery(slug).queryKey }) > 0
}

/** Without data, a read that has already started is not replaced by a newer one, and can be from before the change. */
function isFirstRead(client: QueryClient, queryKey: QueryKey): boolean {
  return client.isFetching({ queryKey, predicate: ({ state }) => state.data === undefined }) > 0
}
