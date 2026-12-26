import { NotFoundError } from "../../../kernel/domain-error.js"
import type { Player } from "../domain/player.js"
import type { PlayerRepository } from "./ports/player-repository.js"

export class UpdateMyNickname {
  constructor(
    private readonly players: Pick<PlayerRepository, "updateNickname">
  ) {}

  async execute(input: {
    groupId: string
    userId: string
    nickname: string | null
  }): Promise<Player> {
    const updated = await this.players.updateNickname(input)
    if (!updated) throw new NotFoundError()
    return updated
  }
}
