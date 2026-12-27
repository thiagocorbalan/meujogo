import { requireAdmin } from "../../../kernel/require-admin.js"
import { newInvite, type Invite } from "../domain/invite.js"
import type { ActorRef, InviteRepository } from "./ports/invite-repository.js"

export class ReplaceGroupInvite {
  constructor(
    private readonly invites: Pick<InviteRepository, "replace">,
    private readonly newToken: () => string,
    private readonly now: () => Date
  ) {}

  execute(actor: ActorRef): Promise<Invite> {
    return this.invites.replace(actor, async (group) => {
      requireAdmin(group.actorRole)
      const invite = newInvite(this.newToken(), this.now())
      await group.save(invite)
      await group.record({
        action: "invite_generated",
        targetId: actor.groupId,
        data: {},
      })
      return invite
    })
  }
}
