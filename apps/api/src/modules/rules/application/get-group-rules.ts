import { hasUnseenVersion, type GroupRules } from "../domain/group-rules.js"
import type {
  GroupRulesRepository,
  MemberRef,
} from "./ports/group-rules-repository.js"

export interface GroupRulesView {
  readonly rules: GroupRules | null
  readonly hasUnseenVersion: boolean
}

export class GetGroupRules {
  constructor(
    private readonly repository: Pick<GroupRulesRepository, "find">
  ) {}

  async execute(member: MemberRef): Promise<GroupRulesView> {
    const { rules, seenVersion } = await this.repository.find(member)
    return { rules, hasUnseenVersion: hasUnseenVersion(rules, seenVersion) }
  }
}
