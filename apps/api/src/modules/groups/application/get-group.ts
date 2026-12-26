import type { GroupAccess } from "../../../kernel/group-access.js"
import type { GroupDetail } from "../domain/group.js"
import type { GroupRepository } from "./ports/group-repository.js"

export class GetGroup {
  constructor(private readonly groups: Pick<GroupRepository, "findDetail">) {}

  execute(access: GroupAccess): Promise<GroupDetail> {
    return this.groups.findDetail(access)
  }
}
