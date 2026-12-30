import { NotFoundError } from "../../../kernel/domain-error.js"
import type { OpenGames } from "../../../kernel/open-games.js"
import type {
  PlayerGames,
  PlayerStatusChange,
} from "../../../kernel/player-games.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import { changesGames, type Player } from "../domain/player.js"
import type { PlayerRepository } from "./ports/player-repository.js"

/** The player and the games change together, or neither does. */
export class ChangePlayerStatus {
  constructor(
    private readonly players: Pick<PlayerRepository, "update">,
    private readonly games: Pick<PlayerGames, "statusChanged">,
    private readonly transactions: TransactionRunner,
    private readonly openGames: Pick<OpenGames, "playersChanged">
  ) {}

  async execute(change: PlayerStatusChange): Promise<Player> {
    const { groupId, playerId, status } = change
    const { player, reachesGames } = await this.transactions.run(async () => {
      const changesAnswers = await this.games.statusChanged(change)
      const updated = await this.players.update(
        { groupId, playerId },
        { status }
      )
      if (!updated) throw new NotFoundError()
      return {
        player: updated.current,
        reachesGames: changesAnswers || changesGames(updated),
      }
    })
    if (reachesGames) this.openGames.playersChanged(groupId)
    return player
  }
}
