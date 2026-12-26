import { NotFoundError } from "../../../kernel/domain-error.js"
import type { Player } from "../domain/player.js"
import type { PlayerRef, PlayerRepository } from "./ports/player-repository.js"

export class DeactivatePlayer {
  constructor(private readonly players: Pick<PlayerRepository, "update">) {}

  async execute(ref: PlayerRef): Promise<Player> {
    const updated = await this.players.update(ref, { status: "inactive" })
    if (!updated) throw new NotFoundError()
    return updated
  }
}
