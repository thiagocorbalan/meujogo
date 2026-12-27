import { requireOpen } from "../domain/invite.js"
import type { InvitedGroup } from "../domain/invited-group.js"
import { requireWellFormed } from "./invite-token.js"
import type { InviteRepository } from "./ports/invite-repository.js"

export class GetInvitedGroup {
  constructor(
    private readonly invites: Pick<InviteRepository, "findByToken">,
    private readonly now: () => Date
  ) {}

  async execute(token: string): Promise<InvitedGroup> {
    requireWellFormed(token)
    return requireOpen(await this.invites.findByToken(token), this.now())
  }
}
