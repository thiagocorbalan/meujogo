import type { GroupSummary } from "../domain/group.js"
import type { GroupRepository } from "./ports/group-repository.js"

export class ListMyGroups {
  constructor(private readonly groups: Pick<GroupRepository, "listByMember">) {}

  execute(userId: string): Promise<GroupSummary[]> {
    return this.groups.listByMember(userId)
  }
}
