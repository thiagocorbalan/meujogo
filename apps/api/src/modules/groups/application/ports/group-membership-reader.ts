import type { GroupAccess } from "../../../../kernel/group-access.js"

export const GROUP_MEMBERSHIP_READER = Symbol("GroupMembershipReader")

export interface GroupMembershipReader {
  findActive(input: {
    slug: string
    userId: string
  }): Promise<GroupAccess | null>
}
