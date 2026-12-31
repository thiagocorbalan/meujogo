import { usesAttributes } from "../../../kernel/uses-attributes.js"
import { compareForRating, type Player } from "../domain/player.js"
import type { PlayerRepository } from "./ports/player-repository.js"

export class ListPlayerAttributes {
  constructor(
    private readonly players: Pick<
      PlayerRepository,
      "findGoalkeeperMode" | "list"
    >
  ) {}

  async execute(filter: {
    groupId: string
    rated?: boolean
  }): Promise<Player[]> {
    const { groupId, rated } = filter
    const goalkeeperMode = await this.players.findGoalkeeperMode(groupId)
    const players = await this.players.list({ groupId })
    return players
      .filter(({ status }) => status !== "inactive")
      .filter((player) => usesAttributes(player, goalkeeperMode))
      .filter(
        ({ attributesRatedAt }) =>
          rated === undefined || rated === (attributesRatedAt !== null)
      )
      .toSorted(compareForRating)
  }
}
