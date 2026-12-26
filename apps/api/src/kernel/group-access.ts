import type { GroupRole } from "./group-role.js"

export interface GroupAccess {
  readonly groupId: string
  readonly slug: string
  readonly memberId: string
  readonly role: GroupRole
}

export const AUTHORIZE_GROUP_MEMBER = Symbol("AuthorizeGroupMember")

export interface AuthorizeGroupMember {
  execute(input: {
    slug: string
    userId: string
    minimumRole: GroupRole
  }): Promise<GroupAccess>
}
