import { NotFoundError } from "../../../kernel/domain-error.js"
import type { ImageStore } from "../../../kernel/image-store.js"
import type { PlayerRef, PlayerRepository } from "./ports/player-repository.js"

export class DeletePlayer {
  constructor(
    private readonly players: Pick<PlayerRepository, "delete">,
    private readonly images: Pick<ImageStore, "delete">
  ) {}

  async execute(ref: PlayerRef): Promise<void> {
    const deleted = await this.players.delete(ref)
    if (!deleted) throw new NotFoundError()
    if (deleted.avatarKey) await this.images.delete(deleted.avatarKey)
  }
}
