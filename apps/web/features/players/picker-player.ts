import type { PlayerIdentity } from "@meujogo/shared"
import type { PickerPlayer } from "@meujogo/ui/components/mj/player-picker"
import { initialsOf } from "@meujogo/ui/lib/initials"
import { displayName } from "./player-names"

/** A player as `PlayerPicker` takes one, found by the nickname and by the name. */
export function pickerPlayer(player: Pick<PlayerIdentity, "id" | "name" | "nickname" | "avatarUrl">): PickerPlayer {
  const name = displayName(player)
  return {
    id: player.id,
    name,
    fullName: player.name,
    initials: initialsOf(name),
    photo: player.avatarUrl ?? undefined,
  }
}
