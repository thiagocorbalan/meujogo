import { NotFoundError } from "../../../kernel/domain-error.js"
import {
  playerChanges,
  type Player,
  type PlayerProfile,
} from "../domain/player.js"
import type { PlayerRef, PlayerRepository } from "./ports/player-repository.js"

export class UpdatePlayer {
  constructor(
    private readonly players: Pick<PlayerRepository, "update">,
    private readonly now: () => Date
  ) {}

  async execute(
    ref: PlayerRef,
    changes: Partial<PlayerProfile>
  ): Promise<Player> {
    const updated = await this.players.update(
      ref,
      playerChanges(changes, this.now())
    )
    if (!updated) throw new NotFoundError()
    return updated
  }
}
