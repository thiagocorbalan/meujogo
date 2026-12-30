import { NotFoundError } from "../../../kernel/domain-error.js"
import type { ImageStore } from "../../../kernel/image-store.js"
import type { OpenGames } from "../../../kernel/open-games.js"
import type { PlayerRef, PlayerRepository } from "./ports/player-repository.js"

export class DeletePlayer {
  constructor(
    private readonly players: Pick<PlayerRepository, "delete">,
    private readonly images: Pick<ImageStore, "delete">,
    private readonly openGames: Pick<OpenGames, "playersChanged">
  ) {}

  async execute(ref: PlayerRef): Promise<void> {
    const deleted = await this.players.delete(ref)
    if (!deleted) throw new NotFoundError()
    this.openGames.playersChanged(ref.groupId)
    if (deleted.avatarKey) await this.images.delete(deleted.avatarKey)
  }
}
