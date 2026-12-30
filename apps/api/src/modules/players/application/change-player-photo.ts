import { ForbiddenError, NotFoundError } from "../../../kernel/domain-error.js"
import { hasMinimumRole, type GroupRole } from "../../../kernel/group-role.js"
import type { ImageStore } from "../../../kernel/image-store.js"
import type { OpenGames } from "../../../kernel/open-games.js"
import { requireNotRemoved } from "../domain/player.js"
import type { PlayerRef, PlayerRepository } from "./ports/player-repository.js"

export class ChangePlayerPhoto {
  constructor(
    private readonly players: Pick<PlayerRepository, "find" | "replaceAvatar">,
    private readonly images: ImageStore,
    private readonly openGames: Pick<OpenGames, "playersChanged">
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
    this.openGames.playersChanged(input.groupId)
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
    requireNotRemoved(player)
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
