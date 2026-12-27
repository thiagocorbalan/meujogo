import type { GroupRulesView } from "./get-group-rules.js"
import type {
  GroupRulesChange,
  GroupRulesRepository,
  MemberRef,
} from "./ports/group-rules-repository.js"

export class SaveGroupRules {
  constructor(
    private readonly repository: Pick<GroupRulesRepository, "save">
  ) {}

  async execute(
    member: MemberRef,
    change: GroupRulesChange
  ): Promise<GroupRulesView> {
    const rules = await this.repository.save(member, change)
    return { rules, hasUnseenVersion: false }
  }
}
