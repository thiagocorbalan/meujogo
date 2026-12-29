import { and, count, eq, ne, sql } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import {
  isDeadlock,
  isLockTimeout,
  isUniqueViolation,
} from "../../../db/postgres-error.js"
import {
  group,
  groupMember,
  groupSlugHistory,
} from "../../../db/schema/index.js"
import type { GroupRole } from "../../../kernel/group-role.js"
import type {
  EditorRef,
  GroupIdentityRepository,
  LockedGroupIdentity,
} from "../application/ports/group-identity-repository.js"
import { IdentityBusyError } from "../domain/group-identity-errors.js"
import type { GroupIdentityChanges } from "../domain/group-identity.js"
import type { GroupSummary } from "../domain/group.js"
import { GROUP_COLUMNS } from "./group-columns.js"

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0]
type SavedGroup = Omit<GroupSummary, "role">

export class DrizzleGroupIdentityRepository implements GroupIdentityRepository {
  constructor(private readonly db: Database) {}

  async edit<Result>(
    editor: EditorRef,
    work: (identity: LockedGroupIdentity) => Promise<Result>
  ): Promise<Result> {
    try {
      return await this.db.transaction(async (tx) => {
        // Whoever waits holds a connection that the other groups need.
        await tx.execute(sql`set local lock_timeout = '1s'`)
        const editorRole = await lockRole(tx, editor)
        const saved = await lockGroup(tx, editor.groupId)
        return work(new DrizzleLockedGroupIdentity(tx, saved, editorRole))
      })
    } catch (error) {
      // Two groups that want the address of each other wait in a circle.
      if (isLockTimeout(error) || isDeadlock(error)) {
        throw new IdentityBusyError()
      }
      throw error
    }
  }
}

class DrizzleLockedGroupIdentity implements LockedGroupIdentity {
  constructor(
    private readonly tx: Transaction,
    private readonly before: SavedGroup,
    readonly editorRole: GroupRole | null
  ) {}

  get slug(): string {
    return this.before.slug
  }

  /**
   * The address moves between two tables, so no index covers both.
   * Writing it first waits for a group that is leaving it, and only then does
   * the history tell whether the address is reserved.
   */
  async takeSlug(slug: string): Promise<boolean> {
    if (!(await this.writeSlug(slug))) return false
    if (await this.isReservedByAnother(slug)) return false
    await this.tx
      .delete(groupSlugHistory)
      .where(
        and(
          eq(groupSlugHistory.groupId, this.before.id),
          eq(groupSlugHistory.slug, slug)
        )
      )
    await this.tx
      .insert(groupSlugHistory)
      .values({ groupId: this.before.id, slug: this.before.slug })
    return true
  }

  async countOldSlugs(): Promise<number> {
    const [row] = await this.tx
      .select({ total: count() })
      .from(groupSlugHistory)
      .where(eq(groupSlugHistory.groupId, this.before.id))
    return row?.total ?? 0
  }

  async save({
    name,
    accentColor,
  }: Omit<GroupIdentityChanges, "slug">): Promise<SavedGroup> {
    const [saved] =
      name === undefined && accentColor === undefined
        ? await this.tx.select(GROUP_COLUMNS).from(group).where(this.isGroup())
        : await this.tx
            .update(group)
            .set({ name, accentColor })
            .where(this.isGroup())
            .returning(GROUP_COLUMNS)
    if (!saved) throw new Error("Group identity was not saved")
    return saved
  }

  async replaceEmblem(
    emblemKey: string | null
  ): Promise<{ previousKey: string | null }> {
    await this.tx.update(group).set({ emblemKey }).where(this.isGroup())
    return { previousKey: this.before.emblemKey }
  }

  private async writeSlug(slug: string): Promise<boolean> {
    try {
      await this.tx.update(group).set({ slug }).where(this.isGroup())
      return true
    } catch (error) {
      if (isUniqueViolation(error)) return false
      throw error
    }
  }

  private async isReservedByAnother(slug: string): Promise<boolean> {
    const found = await this.tx
      .select({ slug: groupSlugHistory.slug })
      .from(groupSlugHistory)
      .where(
        and(
          eq(groupSlugHistory.slug, slug),
          ne(groupSlugHistory.groupId, this.before.id)
        )
      )
    return found.length > 0
  }

  private isGroup() {
    return eq(group.id, this.before.id)
  }
}

/** The member comes before the group, as in the changes of members. */
async function lockRole(
  tx: Transaction,
  { groupId, memberId }: EditorRef
): Promise<GroupRole | null> {
  const [locked] = await tx
    .select({ role: groupMember.role })
    .from(groupMember)
    .where(
      and(
        eq(groupMember.groupId, groupId),
        eq(groupMember.id, memberId),
        eq(groupMember.status, "active")
      )
    )
    .for("share")
  return locked?.role ?? null
}

/** Lets others add rows to the group meanwhile. */
async function lockGroup(
  tx: Transaction,
  groupId: string
): Promise<SavedGroup> {
  const [locked] = await tx
    .select(GROUP_COLUMNS)
    .from(group)
    .where(eq(group.id, groupId))
    .for("no key update")
  if (!locked) throw new Error("Group not found")
  return locked
}
