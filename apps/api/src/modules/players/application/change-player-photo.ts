import { ForbiddenError, NotFoundError } from "../../../kernel/domain-error.js"
import { hasMinimumRole, type GroupRole } from "../../../kernel/group-role.js"
import type { ImageStore } from "../../../kernel/image-store.js"
import type { Player } from "../domain/player.js"
import type { PlayerRef } from "./ports/player-repository.js"

interface PlayerPhotos {
  find(ref: PlayerRef): Promise<Pick<Player, "userId"> | null>
  replaceAvatar(
    ref: PlayerRef,
    avatarKey: string
  ): Promise<{ previousKey: string | null } | null>
}

export class ChangePlayerPhoto {
  constructor(
    private readonly players: PlayerPhotos,
    private readonly images: ImageStore
  ) {}

  async execute(
    input: PlayerRef & {
      userId: string
      role: GroupRole
      content: Uint8Array
    }
  ): Promise<string> {
    await this.authorize(input)
    const key = await this.images.save(input.content)
    const previousKey = await this.replace(input, key)
    if (previousKey) await this.images.delete(previousKey)
    return this.images.urlOf(key)
  }

  private async authorize(
    input: PlayerRef & { userId: string; role: GroupRole }
  ): Promise<void> {
    const player = await this.players.find(input)
    if (!player) throw new NotFoundError()
    const isAllowed =
      hasMinimumRole(input.role, "admin") || player.userId === input.userId
    if (!isAllowed) throw new ForbiddenError()
  }

  private async replace(ref: PlayerRef, key: string): Promise<string | null> {
    try {
      const replaced = await this.players.replaceAvatar(ref, key)
      if (!replaced) throw new NotFoundError()
      return replaced.previousKey
    } catch (error) {
      await this.images.delete(key)
      throw error
    }
  }
}
