import { NotFoundError } from "../../../kernel/domain-error.js"
import type {
  PlayerGames,
  PlayerStatusChange,
} from "../../../kernel/player-games.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import type { Player } from "../domain/player.js"
import type { PlayerRepository } from "./ports/player-repository.js"

/** The player and the games change together, or neither does. */
export class ChangePlayerStatus {
  constructor(
    private readonly players: Pick<PlayerRepository, "update">,
    private readonly games: Pick<PlayerGames, "statusChanged">,
    private readonly transactions: TransactionRunner
  ) {}

  execute(change: PlayerStatusChange): Promise<Player> {
    const { groupId, playerId, status } = change
    return this.transactions.run(async () => {
      await this.games.statusChanged(change)
      const updated = await this.players.update(
        { groupId, playerId },
        { status }
      )
      if (!updated) throw new NotFoundError()
      return updated
    })
  }
}
