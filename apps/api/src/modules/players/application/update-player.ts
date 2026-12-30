import { NotFoundError } from "../../../kernel/domain-error.js"
import type { PlayerGames } from "../../../kernel/player-games.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import {
  playerChanges,
  type Player,
  type PlayerProfile,
} from "../domain/player.js"
import type { PlayerRef, PlayerRepository } from "./ports/player-repository.js"

export class UpdatePlayer {
  constructor(
    private readonly players: Pick<PlayerRepository, "update">,
    private readonly games: Pick<PlayerGames, "moveToGoal">,
    private readonly transactions: TransactionRunner,
    private readonly now: () => Date
  ) {}

  execute(
    { changedBy, ...ref }: PlayerRef & { readonly changedBy: string },
    changes: Partial<PlayerProfile>
  ): Promise<Player> {
    return this.transactions.run(async () => {
      if (changes.position === "goalkeeper") {
        await this.games.moveToGoal({ ...ref, changedBy })
      }
      const updated = await this.players.update(
        ref,
        playerChanges(changes, this.now())
      )
      if (!updated) throw new NotFoundError()
      return updated
    })
  }
}
