import type { MatchEvent } from "./types.ts"

export function validEvent<Event extends MatchEvent>(
  events: readonly Event[],
  id: string
): Event | undefined {
  return events.find(
    ({ clientEventId, isVoided }) => clientEventId === id && !isVoided
  )
}
