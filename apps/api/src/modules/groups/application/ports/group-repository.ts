import type { GroupAccess } from "../../../../kernel/group-access.js"
import type { GroupDetail, GroupSummary, NewGroup } from "../../domain/group.js"

export const GROUP_REPOSITORY = Symbol("GroupRepository")

export interface GroupRepository {
  /** The base itself and every slug that starts with the base and a hyphen. */
  findTakenSlugs(base: string): Promise<ReadonlySet<string>>
  /** Saves everything or nothing. `null` means the slug is already taken. */
  create(group: NewGroup): Promise<GroupSummary | null>
  listByMember(userId: string): Promise<GroupSummary[]>
  findDetail(access: GroupAccess): Promise<GroupDetail>
}
