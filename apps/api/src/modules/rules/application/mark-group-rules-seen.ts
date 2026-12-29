import type {
  GroupRulesRepository,
  MemberRef,
} from "./ports/group-rules-repository.js"

export class MarkGroupRulesSeen {
  constructor(
    private readonly repository: Pick<GroupRulesRepository, "markSeen">
  ) {}

  execute(member: MemberRef, version: number): Promise<void> {
    return this.repository.markSeen(member, version)
  }
}
