import { inListOrder, type Member } from "../domain/member.js"
import type { MemberRepository } from "./ports/member-repository.js"
import { toMember } from "./to-member.js"

export class ListMembers {
  constructor(private readonly members: Pick<MemberRepository, "list">) {}

  async execute(groupId: string): Promise<Member[]> {
    const records = await this.members.list(groupId)
    return inListOrder(records.map(toMember))
  }
}
