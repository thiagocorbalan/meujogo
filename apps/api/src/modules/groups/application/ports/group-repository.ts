import type { GroupAccess } from "../../../../kernel/group-access.js"
import type { GroupOwnership } from "../../../../kernel/group-ownership.js"
import type {
  GroupDetail,
  GroupSummary,
  NewGroup,
  OwnedGroup,
} from "../../domain/group.js"

export const GROUP_REPOSITORY = Symbol("GroupRepository")

/** The account that will own the group, while no other request changes what it owns. */
export interface OwnerInCreation {
  readOwnership(): Promise<GroupOwnership>
  /** The base itself and every slug that starts with it and a hyphen, in use or already left. */
  findTakenSlugs(base: string): Promise<ReadonlySet<string>>
  findOwned(groupId: string): Promise<OwnedGroup | null>
  /** Saves everything or nothing. `null` means the slug or the id is already taken. */
  create(group: NewGroup): Promise<GroupSummary | null>
}

export interface GroupRepository {
  /**
   * Holds the account until the end of the work, saved whole or not at all.
   * Throws `GroupsBusyError` when the turn takes too long to come.
   */
  createAs<Result>(
    ownerId: string,
    work: (owner: OwnerInCreation) => Promise<Result>
  ): Promise<Result>
  listByMember(userId: string): Promise<GroupSummary[]>
  findDetail(access: GroupAccess): Promise<GroupDetail>
}
