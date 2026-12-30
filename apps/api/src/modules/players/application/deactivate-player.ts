import { NotFoundError } from "../../../kernel/domain-error.js"
import type { PlayerGames } from "../../../kernel/player-games.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import type { Player } from "../domain/player.js"
import type { PlayerRef, PlayerRepository } from "./ports/player-repository.js"

export class DeactivatePlayer {
  constructor(
    private readonly players: Pick<PlayerRepository, "update">,
    private readonly games: PlayerGames,
    private readonly transactions: TransactionRunner
  ) {}

  execute({
    changedBy,
    ...ref
  }: PlayerRef & { readonly changedBy: string }): Promise<Player> {
    return this.transactions.run(async () => {
      await this.games.statusChanged({ ...ref, status: "inactive", changedBy })
      const updated = await this.players.update(ref, { status: "inactive" })
      if (!updated) throw new NotFoundError()
      return updated
    })
  }
}
