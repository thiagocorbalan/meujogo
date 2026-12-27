import { and, eq, sql, type SQL } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import { groupMember, groupRules, user } from "../../../db/schema/index.js"
import { NotFoundError } from "../../../kernel/domain-error.js"
import type {
  GroupRulesChange,
  GroupRulesRepository,
  MemberGroupRules,
  MemberRef,
} from "../application/ports/group-rules-repository.js"
import type { GroupRules } from "../domain/group-rules.js"

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0]

const RULES_COLUMNS = {
  contentMd: groupRules.contentMd,
  version: groupRules.version,
  updatedAt: groupRules.updatedAt,
}

export class DrizzleGroupRulesRepository implements GroupRulesRepository {
  constructor(private readonly db: Database) {}

  async find(member: MemberRef): Promise<MemberGroupRules> {
    const [found] = await this.db
      .select({
        seenVersion: groupMember.rulesSeenVersion,
        rules: RULES_COLUMNS,
      })
      .from(groupMember)
      .leftJoin(groupRules, eq(groupRules.groupId, groupMember.groupId))
      .where(isMember(member))
    if (!found) throw new NotFoundError()
    return found
  }

  save(
    member: MemberRef,
    { contentMd, userId }: GroupRulesChange
  ): Promise<GroupRules> {
    return this.db.transaction(async (tx) => {
      await lockAccount(tx, userId)
      const saved = await raiseVersion(tx, member.groupId, contentMd, userId)
      const seen = await tx
        .update(groupMember)
        .set({ rulesSeenVersion: saved.version })
        .where(isMember(member))
        .returning({ id: groupMember.id })
      if (seen.length === 0) throw new NotFoundError()
      return saved
    })
  }

  async markSeen(member: MemberRef, version: number): Promise<void> {
    const seen = sql`least(${version}::integer, ${groupRules.version})`
    await this.db
      .update(groupMember)
      .set({ rulesSeenVersion: seen })
      .from(groupRules)
      .where(
        and(
          eq(groupMember.groupId, member.groupId),
          eq(groupMember.id, member.memberId),
          eq(groupRules.groupId, groupMember.groupId),
          sql`coalesce(${groupMember.rulesSeenVersion}, 0) < ${seen}`
        )
      )
  }
}

/** Deleting an account also reaches the rules and the member, so the account comes first here too. */
async function lockAccount(tx: Transaction, userId: string): Promise<void> {
  const locked = await tx
    .select({ id: user.id })
    .from(user)
    .where(eq(user.id, userId))
    .for("key share")
  if (locked.length === 0) throw new NotFoundError()
}

async function raiseVersion(
  tx: Transaction,
  groupId: string,
  contentMd: string,
  updatedBy: string
): Promise<GroupRules> {
  // now() is when the transaction began, before it waited for another save.
  const change = { contentMd, updatedBy, updatedAt: sql`clock_timestamp()` }
  const [saved] = await tx
    .insert(groupRules)
    .values({ ...change, groupId, version: 1 })
    .onConflictDoUpdate({
      target: groupRules.groupId,
      set: { ...change, version: sql`${groupRules.version} + 1` },
    })
    .returning(RULES_COLUMNS)
  if (!saved) throw new Error("Group rules were not saved")
  return saved
}

function isMember({ groupId, memberId }: MemberRef): SQL | undefined {
  return and(eq(groupMember.groupId, groupId), eq(groupMember.id, memberId))
}
