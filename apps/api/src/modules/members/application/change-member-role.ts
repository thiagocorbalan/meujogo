import { requireAssignableRole } from "../domain/member-policy.js"
import type { AssignableRole, Member } from "../domain/member.js"
import type {
  MemberActionRef,
  MemberRepository,
} from "./ports/member-repository.js"
import { requireParties } from "./require-parties.js"
import { toMember } from "./to-member.js"

export class ChangeMemberRole {
  constructor(private readonly members: Pick<MemberRepository, "act">) {}

  execute(ref: MemberActionRef, role: AssignableRole): Promise<Member> {
    return this.members.act(ref, async (members) => {
      const { actor, target } = requireParties(members, "admin")
      requireAssignableRole(actor.role, target.role, role)
      if (target.role !== role) {
        await members.changeRole(target.id, role)
        await members.record({
          action: "member_role_changed",
          targetId: target.id,
          data: { userId: target.userId, from: target.role, to: role },
        })
      }
      return toMember(await members.find(target.id))
    })
  }
}
