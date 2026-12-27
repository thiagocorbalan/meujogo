import { NotFoundError } from "../../../kernel/domain-error.js"
import type { OwnPlayerChanges, Player } from "../domain/player.js"
import type {
  PlayerOwner,
  PlayerRepository,
} from "./ports/player-repository.js"

export class UpdateMyPlayer {
  constructor(private readonly players: Pick<PlayerRepository, "updateOwn">) {}

  async execute(
    owner: PlayerOwner,
    { name, nickname }: OwnPlayerChanges
  ): Promise<Player> {
    const updated = await this.players.updateOwn(owner, { name, nickname })
    if (!updated) throw new NotFoundError()
    return updated
  }
}
