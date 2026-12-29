import { byName, type ClaimablePlayer } from "../domain/claimable-player.js"
import type { InvitedGroup } from "../domain/invited-group.js"
import { situationOf } from "../domain/participation.js"
import type { GetInvitedGroup } from "./get-invited-group.js"
import type {
  InviteRepository,
  RulesToAccept,
} from "./ports/invite-repository.js"

export type InviteOptions = { readonly group: InvitedGroup } & (
  | {
      readonly situation: "visitor"
      readonly players: readonly ClaimablePlayer[]
      readonly rules: RulesToAccept | null
    }
  | {
      readonly situation: "member_without_player"
      readonly players: readonly ClaimablePlayer[]
    }
  | { readonly situation: "member" | "pending" }
)

export class GetInviteOptions {
  constructor(
    private readonly getInvitedGroup: GetInvitedGroup,
    private readonly invites: Pick<
      InviteRepository,
      "findParticipation" | "listClaimablePlayers" | "findRules"
    >
  ) {}

  async execute(input: {
    token: string
    userId: string
  }): Promise<InviteOptions> {
    const group = await this.getInvitedGroup.execute(input.token)
    const person = { groupId: group.id, userId: input.userId }
    const { kind } = situationOf(await this.invites.findParticipation(person))
    switch (kind) {
      case "member":
      case "pending":
        return { situation: kind, group }
      case "member_without_player":
        return {
          situation: kind,
          group,
          players: await this.listPlayers(group.id),
        }
      case "visitor": {
        const players = await this.listPlayers(group.id)
        const rules = await this.invites.findRules(group.id)
        return { situation: kind, group, players, rules }
      }
    }
  }

  private async listPlayers(groupId: string): Promise<ClaimablePlayer[]> {
    return byName(await this.invites.listClaimablePlayers(groupId))
  }
}
