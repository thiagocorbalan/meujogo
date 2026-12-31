import type { MatchCommand } from "@meujogo/engines"
import { idIn } from "./command-ids"
import type { GivenCommand } from "./command-queue"

const HOUR_MS = 60 * 60 * 1000
const SENDABLE_MS = 24 * HOUR_MS
const TELLABLE_MS = 7 * 24 * HOUR_MS

/** Given too long ago to change the match. */
export function isExpired(given: Pick<GivenCommand, "givenAtWallMs">, wallMs: number): boolean {
  return ageMs(given, wallMs) > SENDABLE_MS
}

/** Too old even to be told about. */
export function isForgettable(given: Pick<GivenCommand, "givenAtWallMs">, wallMs: number): boolean {
  return ageMs(given, wallMs) > TELLABLE_MS
}

/** Whichever is ahead: a clock that was put back must not hold a command for ever. */
function ageMs({ givenAtWallMs }: Pick<GivenCommand, "givenAtWallMs">, wallMs: number): number {
  return Math.abs(wallMs - givenAtWallMs)
}

/** Whether there is nothing left of the command without the other one. */
export function dependsOn(command: MatchCommand, other: MatchCommand): boolean {
  const id = idIn(other)
  if (id === null || other.type === "resume") return false
  switch (command.type) {
    case "undo":
      return command.targetId === id
    case "assist":
      return command.goalEventId === id
    case "resume":
      return command.clientEventId === id
    default:
      return false
  }
}

export function dependentsOf<Given extends GivenCommand>(given: readonly Given[], other: GivenCommand): Given[] {
  return given.filter((one) => one !== other && dependsOn(one.command, other.command))
}
