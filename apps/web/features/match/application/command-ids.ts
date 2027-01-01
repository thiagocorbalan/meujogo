import type { MatchCommand } from "@meujogo/engines"

/** The event of the timeline that the command makes or changes. */
export function eventIdOf(command: MatchCommand): string | null {
  return command.type === "assist" ? command.goalEventId : idIn(command)
}

/** `null` for what the server recognizes without one. */
export function idIn(command: MatchCommand): string | null {
  return "clientEventId" in command ? command.clientEventId : null
}
