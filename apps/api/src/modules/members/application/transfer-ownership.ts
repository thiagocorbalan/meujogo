import type { Member } from "../domain/member.js"
import type {
  MemberActionRef,
  MemberRepository,
} from "./ports/member-repository.js"
import { requireParties } from "./require-parties.js"
import { toMember } from "./to-member.js"

export class TransferOwnership {
  constructor(private readonly members: Pick<MemberRepository, "act">) {}

  execute(ref: MemberActionRef): Promise<Member> {
    return this.members.act(ref, async (members) => {
      const { actor, target } = requireParties(members, "owner")
      if (actor.id !== target.id) {
        // The previous owner steps down first: the group never has two.
        await members.changeRole(actor.id, "admin")
        await members.changeRole(target.id, "owner")
        await members.record({
          action: "ownership_transferred",
          targetId: target.id,
          data: { userId: target.userId },
        })
      }
      return toMember(await members.find(target.id))
    })
  }
}
