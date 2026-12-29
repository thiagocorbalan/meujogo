import { requireManageable } from "../domain/member-policy.js"
import type { Member } from "../domain/member.js"
import type {
  MemberActionRef,
  MemberRepository,
} from "./ports/member-repository.js"
import { requireParties } from "./require-parties.js"
import { toMember } from "./to-member.js"

export class UnlinkMemberPlayer {
  constructor(private readonly members: Pick<MemberRepository, "act">) {}

  execute(ref: MemberActionRef): Promise<Member> {
    return this.members.act(ref, async (members) => {
      const { actor, target } = requireParties(members, "admin")
      requireManageable(actor.role, target.role)
      const playerId = await members.unlinkPlayer(target.userId)
      if (playerId) {
        await members.record({
          action: "player_unlinked",
          targetId: target.id,
          data: { userId: target.userId, playerId },
        })
      }
      return toMember(await members.find(target.id))
    })
  }
}
