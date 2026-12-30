import type { MatchIntent } from "./command-of"
import { keyOf } from "./command-store"
import type { GatewayCommand, ReceivedMatch } from "./match-gateway"

/** `null` for what the server recognizes without one. */
export function idIn(command: GatewayCommand): string | null {
  return "clientEventId" in command ? command.clientEventId : null
}

type Identified = { readonly intent: MatchIntent; readonly command: GatewayCommand }

export type CommandIds = ReturnType<typeof createCommandIds>

/**
 * One that got no answer may have been written. Asked again, it goes with the same identity, by which the
 * server tells it from a new one.
 */
export function createCommandIds(newId: () => string) {
  const kept = new Map<string, Set<string>>()
  const undone = new Set<string>()
  return {
    next(intent: MatchIntent, { events, voidedEventIds, pauses }: ReceivedMatch): string {
      const taken = new Set([
        ...events.map(({ id }) => id),
        ...voidedEventIds,
        ...undone,
        ...pauses.map(({ clientEventId }) => clientEventId),
      ])
      return [...(kept.get(keyOf(intent)) ?? [])].find((id) => !taken.has(id)) ?? newId()
    },
    /** The server would take the next event with that identity as the one to undo. */
    retire: (eventId: string) => void undone.add(eventId),
    keep({ intent, command }: Identified): void {
      const id = idIn(command)
      if (id !== null) kept.set(keyOf(intent), new Set([...(kept.get(keyOf(intent)) ?? []), id]))
    },
    settle({ intent, command }: Identified): void {
      const id = idIn(command)
      if (id !== null) kept.get(keyOf(intent))?.delete(id)
    },
  }
}
