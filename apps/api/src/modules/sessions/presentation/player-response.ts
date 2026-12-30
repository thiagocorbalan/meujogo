import type { PlayerIdentity } from "@meujogo/shared"
import type { ImageStore } from "../../../kernel/image-store.js"
import type { RosterPlayer } from "../application/ports/attendance-roster.js"

export interface PlayerReader {
  readonly userId: string
  readonly images: Pick<ImageStore, "urlOf">
}

export function toPlayerResponse(
  player: RosterPlayer,
  { userId, images }: PlayerReader
): PlayerIdentity {
  const { id, name, nickname, position, type, elo } = player
  return {
    id,
    name,
    nickname,
    avatarUrl: player.avatarKey && images.urlOf(player.avatarKey),
    position,
    type,
    elo,
    isMe: player.userId === userId,
  }
}
