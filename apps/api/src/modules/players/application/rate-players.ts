import { NotFoundError } from "../../../kernel/domain-error.js"
import {
  compareForRating,
  type Player,
  type PlayerRating,
} from "../domain/player.js"
import type { PlayerRepository } from "./ports/player-repository.js"

export class RatePlayers {
  constructor(
    private readonly players: Pick<PlayerRepository, "rate">,
    private readonly now: () => Date
  ) {}

  async execute(input: {
    groupId: string
    ratings: readonly PlayerRating[]
  }): Promise<Player[]> {
    const rated = await this.players.rate(
      input.groupId,
      input.ratings,
      this.now()
    )
    if (!rated) throw new NotFoundError()
    return rated.toSorted(compareForRating)
  }
}
