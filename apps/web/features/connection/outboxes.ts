import type { QueryClient } from "@tanstack/react-query"
import type { SendingState } from "../../lib/sending-state"

/** How much of a match, or of a whole session, did not get to the server. */
export type UnsentCount = { readonly count: number; readonly state: SendingState }

type Place = { sessionId: string; matchId: string }

const EMPTY: UnsentCount = { count: 0, state: "flowing" }
/** What speaks for the session, when its matches are not in the same state. */
const BY_WEIGHT: readonly SendingState[] = ["signed_out", "held", "resumed", "flowing"]

export type Outboxes = ReturnType<typeof createOutboxes>

const stores = new WeakMap<QueryClient, Outboxes>()

/** Of the account that is signed in, because what it marked is thrown away with its queries. */
export function outboxesOf(queryClient: QueryClient): Outboxes {
  const known = stores.get(queryClient)
  if (known) return known
  const created = createOutboxes()
  stores.set(queryClient, created)
  return created
}

function createOutboxes() {
  const matches = new Map<string, Map<string, UnsentCount>>()
  const sessions = new Map<string, UnsentCount>()
  const listeners = new Map<string, Set<() => void>>()
  const screens = new Map<string, number>()

  function update(sessionId: string, change: (matches: Map<string, UnsentCount>) => void): void {
    const ofSession = matches.get(sessionId) ?? new Map<string, UnsentCount>()
    matches.set(sessionId, ofSession)
    change(ofSession)
    const next = summaryOf([...ofSession.values()])
    const last = sessions.get(sessionId) ?? EMPTY
    if (last.count === next.count && last.state === next.state) return
    sessions.set(sessionId, next)
    listeners.get(sessionId)?.forEach((listener) => listener())
  }

  return {
    get: (sessionId: string): UnsentCount => sessions.get(sessionId) ?? EMPTY,
    set: ({ sessionId, matchId }: Place, outbox: UnsentCount) => update(sessionId, (ofSession) => ofSession.set(matchId, outbox)),
    remove: ({ sessionId, matchId }: Place) => update(sessionId, (ofSession) => ofSession.delete(matchId)),
    subscribe(sessionId: string, listener: () => void): () => void {
      const ofSession = listeners.get(sessionId) ?? new Set()
      listeners.set(sessionId, ofSession.add(listener))
      return () => void ofSession.delete(listener)
    },
    /** Whether some screen writes how the session is, which a notice would only repeat. */
    isShown: (sessionId: string): boolean => (screens.get(sessionId) ?? 0) > 0,
    show(sessionId: string): () => void {
      const add = (by: number) => screens.set(sessionId, (screens.get(sessionId) ?? 0) + by)
      add(1)
      return () => void add(-1)
    },
  }
}

function summaryOf(outboxes: readonly UnsentCount[]): UnsentCount {
  const full = outboxes.filter(({ count }) => count > 0)
  const count = full.reduce((sum, one) => sum + one.count, 0)
  return { count, state: BY_WEIGHT.find((state) => full.some((one) => one.state === state)) ?? "flowing" }
}
