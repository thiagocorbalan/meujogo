import type { OpenGames } from "../../../kernel/open-games.js"
import { newPlayer, type Player } from "../domain/player.js"
import type { PlayerRepository } from "./ports/player-repository.js"

export class CreatePlayersBatch {
  constructor(
    private readonly players: Pick<
      PlayerRepository,
      "findInitialElo" | "create"
    >,
    private readonly openGames: Pick<OpenGames, "playersChanged">,
    private readonly now: () => Date
  ) {}

  async execute(input: {
    groupId: string
    names: readonly string[]
  }): Promise<Player[]> {
    const initialElo = await this.players.findInitialElo(input.groupId)
    const defaults = { initialElo, now: this.now() }
    const created = await this.players.create(
      input.groupId,
      input.names.map((name) => newPlayer({ name }, defaults))
    )
    this.openGames.playersChanged(input.groupId)
    return created
  }
}
