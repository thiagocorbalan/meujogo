import { newPlayer, type Player, type PlayerInput } from "../domain/player.js"
import type { PlayerRepository } from "./ports/player-repository.js"

export class CreatePlayer {
  constructor(
    private readonly players: Pick<
      PlayerRepository,
      "findInitialElo" | "create"
    >,
    private readonly now: () => Date
  ) {}

  async execute(input: {
    groupId: string
    player: PlayerInput
  }): Promise<Player> {
    const initialElo = await this.players.findInitialElo(input.groupId)
    const [created] = await this.players.create(input.groupId, [
      newPlayer(input.player, { initialElo, now: this.now() }),
    ])
    if (!created) throw new Error("Player was not created")
    return created
  }
}
