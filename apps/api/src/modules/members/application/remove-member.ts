import { requireManageable } from "../domain/member-policy.js"
import type {
  MemberActionRef,
  MemberRepository,
} from "./ports/member-repository.js"
import { requireParties } from "./require-parties.js"

export class RemoveMember {
  constructor(private readonly members: Pick<MemberRepository, "act">) {}

  execute(ref: MemberActionRef): Promise<void> {
    return this.members.act(ref, async (members) => {
      const { actor, target } = requireParties(members, "admin")
      requireManageable(actor.role, target.role)
      const { id, userId, role } = target
      await members.delete(id)
      const playerId = await members.unlinkPlayer(userId)
      await members.record({
        action: "member_removed",
        targetId: id,
        data: { userId, role, playerId },
      })
    })
  }
}
