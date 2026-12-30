import type { PlayerStatusChange } from "../../../kernel/player-games.js"
import type { Player } from "../domain/player.js"
import type { ChangePlayerStatus } from "./change-player-status.js"

export class ReactivatePlayer {
  constructor(private readonly players: ChangePlayerStatus) {}

  execute(request: Omit<PlayerStatusChange, "status">): Promise<Player> {
    return this.players.execute({ ...request, status: "active" })
  }
}
