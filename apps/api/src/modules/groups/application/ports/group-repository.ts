import type { GroupAccess } from "../../../../kernel/group-access.js"
import type {
  GroupDetail,
  GroupSummary,
  NewGroup,
  OwnedGroup,
} from "../../domain/group.js"

export const GROUP_REPOSITORY = Symbol("GroupRepository")

export interface GroupRepository {
  /** The base itself and every slug that starts with it and a hyphen, in use or already left. */
  findTakenSlugs(base: string): Promise<ReadonlySet<string>>
  findOwned(groupId: string): Promise<OwnedGroup | null>
  /** Saves everything or nothing. `null` means the slug or the id is already taken. */
  create(group: NewGroup): Promise<GroupSummary | null>
  listByMember(userId: string): Promise<GroupSummary[]>
  findDetail(access: GroupAccess): Promise<GroupDetail>
}
