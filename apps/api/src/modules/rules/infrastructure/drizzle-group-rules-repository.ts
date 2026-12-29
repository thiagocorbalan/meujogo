import { and, eq, ne, sql, type SQL } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import { isLockTimeout } from "../../../db/postgres-error.js"
import { groupMember, groupRules, user } from "../../../db/schema/index.js"
import { NotFoundError } from "../../../kernel/domain-error.js"
import type { GroupRole } from "../../../kernel/group-role.js"
import type {
  EditorRef,
  GroupRulesRepository,
  MemberGroupRules,
  MemberRef,
  RulesInEdition,
} from "../application/ports/group-rules-repository.js"
import { writtenRules, type GroupRules } from "../domain/group-rules.js"
import { RulesBusyError } from "../domain/rules-errors.js"

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0]

const RULES_COLUMNS = {
  contentMd: groupRules.contentMd,
  version: groupRules.version,
  updatedAt: groupRules.updatedAt,
}

const NEXT_VERSION = sql`${groupRules.version} + 1`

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
    return { ...found, rules: writtenRules(found.rules) }
  }

  async edit<Result>(
    editor: EditorRef,
    work: (rules: RulesInEdition) => Promise<Result>
  ): Promise<Result> {
    try {
      return await this.db.transaction(async (tx) => {
        // Whoever waits holds a connection that the other groups need.
        await tx.execute(sql`set local lock_timeout = '1s'`)
        await lockAccount(tx, editor.userId)
        const editorRole = await lockRole(tx, editor)
        return work(new DrizzleRulesInEdition(tx, editor, editorRole))
      })
    } catch (error) {
      if (isLockTimeout(error)) throw new RulesBusyError()
      throw error
    }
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

class DrizzleRulesInEdition implements RulesInEdition {
  constructor(
    private readonly tx: Transaction,
    private readonly editor: EditorRef,
    readonly editorRole: GroupRole | null
  ) {}

  async save(contentMd: string): Promise<GroupRules> {
    const saved = await this.raiseVersion(contentMd)
    await this.tx
      .update(groupMember)
      .set({ rulesSeenVersion: saved.version })
      .where(isMember(this.editor))
    return saved
  }

  async clear(): Promise<void> {
    await this.tx
      .update(groupRules)
      .set({ ...this.changeTo(""), version: NEXT_VERSION })
      .where(
        and(
          eq(groupRules.groupId, this.editor.groupId),
          ne(groupRules.contentMd, "")
        )
      )
  }

  private async raiseVersion(contentMd: string): Promise<GroupRules> {
    const change = this.changeTo(contentMd)
    const [saved] = await this.tx
      .insert(groupRules)
      .values({ ...change, groupId: this.editor.groupId, version: 1 })
      .onConflictDoUpdate({
        target: groupRules.groupId,
        set: { ...change, version: NEXT_VERSION },
      })
      .returning(RULES_COLUMNS)
    if (!saved) throw new Error("Group rules were not saved")
    return saved
  }

  private changeTo(contentMd: string) {
    return {
      contentMd,
      updatedBy: this.editor.userId,
      // now() is when the transaction began, before it waited for another save.
      updatedAt: sql`clock_timestamp()`,
    }
  }
}

/** Deleting an account locks it before the member and the rules, so it comes first here too. */
async function lockAccount(tx: Transaction, userId: string): Promise<void> {
  await tx
    .select({ id: user.id })
    .from(user)
    .where(eq(user.id, userId))
    .for("key share")
}

async function lockRole(
  tx: Transaction,
  member: MemberRef
): Promise<GroupRole | null> {
  const [locked] = await tx
    .select({ role: groupMember.role })
    .from(groupMember)
    .where(and(isMember(member), eq(groupMember.status, "active")))
    .for("update")
  return locked?.role ?? null
}

function isMember({ groupId, memberId }: MemberRef): SQL | undefined {
  return and(eq(groupMember.groupId, groupId), eq(groupMember.id, memberId))
}
