import type { Match } from "@meujogo/shared"

type Seen = Pick<Match, "events" | "voidedEventIds">

export type RequestId = {
  readonly id: string
  /** Asked before, and not settled: it may have been written. */
  readonly isRepeated: boolean
  /** Of what was asked in its place before, and may have been written. */
  readonly earlierIds: readonly string[]
}

export type RequestIds = ReturnType<typeof createRequestIds>

/** The identity of what the admin asks, by which the server tells a repeated request from a new one. */
export function createRequestIds(newId: () => string) {
  const subjects = new Map<string, Map<string, string>>()
  return {
    /** `subject` is what the request is about, and `seen` the match of the screen. */
    next(subject: string, request: unknown, seen: Seen): RequestId {
      const kept = [...(subjects.get(subject) ?? [])].filter(([, id]) => !hasRecorded(seen, id))
      const asked = new Map(kept)
      const key = JSON.stringify(request)
      const known = asked.get(key)
      const id = known ?? newId()
      subjects.set(subject, asked.set(key, id))
      return { id, isRepeated: known !== undefined, earlierIds: [...asked.values()].filter((one) => one !== id) }
    },
    /** Of one that was certainly not written. */
    forget(subject: string, { id, isRepeated }: RequestId): void {
      // Another try with this identity may still have been.
      if (isRepeated) return
      const asked = subjects.get(subject)
      asked?.forEach((one, key) => (one === id ? asked.delete(key) : undefined))
    },
    settle: (subject: string) => void subjects.delete(subject),
  }
}

/** Also what was voided since then. */
export function hasRecorded({ events, voidedEventIds }: Seen, eventId: string): boolean {
  return voidedEventIds.includes(eventId) || events.some(({ id }) => id === eventId)
}
