import { and, eq } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import { group, groupMember } from "../../../db/schema/index.js"
import type { GroupAccess } from "../../../kernel/group-access.js"
import type { GroupMembershipReader } from "../application/ports/group-membership-reader.js"

export class DrizzleGroupMembershipReader implements GroupMembershipReader {
  constructor(private readonly db: Database) {}

  async findActive(input: {
    slug: string
    userId: string
  }): Promise<GroupAccess | null> {
    const [access] = await this.db
      .select({
        groupId: group.id,
        slug: group.slug,
        memberId: groupMember.id,
        role: groupMember.role,
      })
      .from(groupMember)
      .innerJoin(group, eq(groupMember.groupId, group.id))
      .where(
        and(
          eq(group.slug, input.slug),
          eq(groupMember.userId, input.userId),
          eq(groupMember.status, "active")
        )
      )
    return access ?? null
  }
}
