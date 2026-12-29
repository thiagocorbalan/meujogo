import { isValid, type Invite } from "../domain/invite.js"
import type { InviteRepository } from "./ports/invite-repository.js"

export class GetGroupInvite {
  constructor(
    private readonly invites: Pick<InviteRepository, "findOf">,
    private readonly now: () => Date
  ) {}

  async execute(groupId: string): Promise<Invite | null> {
    const invite = await this.invites.findOf(groupId)
    return invite && isValid(invite, this.now()) ? invite : null
  }
}
