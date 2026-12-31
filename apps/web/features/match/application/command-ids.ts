import type { MatchCommand } from "@meujogo/engines"

/** `null` for what the server recognizes without one. */
export function idIn(command: MatchCommand): string | null {
  return "clientEventId" in command ? command.clientEventId : null
}
