import { ForbiddenError, NotFoundError } from "../../../kernel/domain-error.js"
import type {
  AuthorizeGroupMember as AuthorizeGroupMemberPort,
  GroupAccess,
} from "../../../kernel/group-access.js"
import { hasMinimumRole, type GroupRole } from "../../../kernel/group-role.js"
import type { GroupMembershipReader } from "./ports/group-membership-reader.js"

export class AuthorizeGroupMember implements AuthorizeGroupMemberPort {
  constructor(private readonly memberships: GroupMembershipReader) {}

  async execute(input: {
    slug: string
    userId: string
    minimumRole: GroupRole
  }): Promise<GroupAccess> {
    const { slug, userId, minimumRole } = input
    const access = await this.memberships.findActive({ slug, userId })
    if (!access) throw new NotFoundError()
    if (!hasMinimumRole(access.role, minimumRole)) throw new ForbiddenError()
    return access
  }
}
