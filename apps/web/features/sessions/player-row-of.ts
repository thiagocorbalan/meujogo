import type { PlayerIdentity } from "@meujogo/shared"
import { initialsOf } from "@meujogo/ui/lib/initials"
import { displayName } from "../players/player-names"

/** A player as the rows of `packages/ui` take one. */
export function playerRowOf(player: PlayerIdentity) {
  const name = displayName(player)
  return { name, initials: initialsOf(name), photo: player.avatarUrl ?? undefined, self: player.isMe }
}
