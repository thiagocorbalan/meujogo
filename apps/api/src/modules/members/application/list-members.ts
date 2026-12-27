import { inListOrder, type Member } from "../domain/member.js"
import type { MemberRepository } from "./ports/member-repository.js"

export class ListMembers {
  constructor(private readonly members: Pick<MemberRepository, "list">) {}

  async execute(groupId: string): Promise<Member[]> {
    return inListOrder(await this.members.list(groupId))
  }
}
