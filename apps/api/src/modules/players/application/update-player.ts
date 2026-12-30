import { NotFoundError } from "../../../kernel/domain-error.js"
import type { OpenGames } from "../../../kernel/open-games.js"
import type { PlayerGames } from "../../../kernel/player-games.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import {
  changesGames,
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
    private readonly openGames: Pick<OpenGames, "playersChanged">,
    private readonly now: () => Date
  ) {}

  async execute(
    { changedBy, ...ref }: PlayerRef & { readonly changedBy: string },
    changes: Partial<PlayerProfile>
  ): Promise<Player> {
    const { player, reachesGames } = await this.transactions.run(async () => {
      const leavesQueue =
        changes.position === "goalkeeper" &&
        (await this.games.moveToGoal({ ...ref, changedBy }))
      const updated = await this.players.update(
        ref,
        playerChanges(changes, this.now())
      )
      if (!updated) throw new NotFoundError()
      return {
        player: updated.current,
        reachesGames: leavesQueue || changesGames(updated),
      }
    })
    if (reachesGames) this.openGames.playersChanged(ref.groupId)
    return player
  }
}
