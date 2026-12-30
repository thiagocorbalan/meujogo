import { NotFoundError } from "../../../kernel/domain-error.js"
import type { OpenGames } from "../../../kernel/open-games.js"
import {
  changesGames,
  type OwnPlayerChanges,
  type Player,
} from "../domain/player.js"
import type {
  PlayerOwner,
  PlayerRepository,
} from "./ports/player-repository.js"

export class UpdateMyPlayer {
  constructor(
    private readonly players: Pick<PlayerRepository, "updateOwn">,
    private readonly openGames: Pick<OpenGames, "playersChanged">
  ) {}

  async execute(
    owner: PlayerOwner,
    { name, nickname }: OwnPlayerChanges
  ): Promise<Player> {
    const updated = await this.players.updateOwn(owner, { name, nickname })
    if (!updated) throw new NotFoundError()
    if (changesGames(updated)) this.openGames.playersChanged(owner.groupId)
    return updated.current
  }
}
