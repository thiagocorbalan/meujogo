import type { Player, PlayerStatus } from "../domain/player.js"
import type { PlayerRepository } from "./ports/player-repository.js"

export class ListPlayers {
  constructor(private readonly players: Pick<PlayerRepository, "list">) {}

  execute(filter: {
    groupId: string
    status?: PlayerStatus
  }): Promise<Player[]> {
    return this.players.list(filter)
  }
}
