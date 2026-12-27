import { fromFirstVisible } from "@meujogo/shared"
import { and, asc, eq, inArray, sql, type SQL } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import { isLockTimeout } from "../../../db/postgres-error.js"
import {
  groupAuditLog,
  groupMember,
  player,
  user,
} from "../../../db/schema/index.js"
import type { GroupRole } from "../../../kernel/group-role.js"
import type {
  MemberActionRef,
  MemberRepository,
  MembersInAction,
} from "../application/ports/member-repository.js"
import type { MemberAuditEntry } from "../domain/member-audit.js"
import { MembersBusyError } from "../domain/member-errors.js"
import type { Member, Membership } from "../domain/member.js"

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0]

export class DrizzleMemberRepository implements MemberRepository {
  constructor(private readonly db: Database) {}

  list(groupId: string): Promise<Member[]> {
    return selectMembers(this.db, isActiveIn(groupId))
  }

  async act<Result>(
    ref: MemberActionRef,
    work: (members: MembersInAction) => Promise<Result>
  ): Promise<Result> {
    try {
      return await this.db.transaction(async (tx) => {
        // Whoever waits holds a connection that the other groups need.
        await tx.execute(sql`set local lock_timeout = '1s'`)
        const locked = await lockParties(tx, ref)
        const find = (memberId: string) =>
          locked.find(({ id }) => id === memberId) ?? null
        return work(
          new DrizzleMembersInAction(
            tx,
            ref.groupId,
            find(ref.actorId),
            find(ref.targetId)
          )
        )
      })
    } catch (error) {
      if (isLockTimeout(error)) throw new MembersBusyError()
      throw error
    }
  }
}

class DrizzleMembersInAction implements MembersInAction {
  constructor(
    private readonly tx: Transaction,
    private readonly groupId: string,
    readonly actor: Membership | null,
    readonly target: Membership | null
  ) {}

  async find(memberId: string): Promise<Member> {
    const [found] = await selectMembers(
      this.tx,
      and(isActiveIn(this.groupId), eq(groupMember.id, memberId))
    )
    if (!found) throw new Error("Member was not found")
    return found
  }

  async changeRole(memberId: string, role: GroupRole): Promise<void> {
    await this.tx
      .update(groupMember)
      .set({ role })
      .where(this.isMember(memberId))
  }

  async delete(memberId: string): Promise<void> {
    await this.tx.delete(groupMember).where(this.isMember(memberId))
  }

  async unlinkPlayer(userId: string): Promise<string | null> {
    const [unlinked] = await this.tx
      .update(player)
      .set({ userId: null })
      .where(and(eq(player.groupId, this.groupId), eq(player.userId, userId)))
      .returning({ id: player.id })
    return unlinked?.id ?? null
  }

  async record({ action, targetId, data }: MemberAuditEntry): Promise<void> {
    if (!this.actor) throw new Error("Audit entry without an actor")
    await this.tx.insert(groupAuditLog).values({
      groupId: this.groupId,
      actorId: this.actor.userId,
      action,
      targetId,
      data,
    })
  }

  private isMember(memberId: string): SQL | undefined {
    return and(
      eq(groupMember.groupId, this.groupId),
      eq(groupMember.id, memberId)
    )
  }
}

/** The fixed order keeps two actions from waiting for each other's rows. */
function lockParties(
  tx: Transaction,
  { groupId, actorId, targetId }: MemberActionRef
): Promise<Membership[]> {
  return tx
    .select({
      id: groupMember.id,
      userId: groupMember.userId,
      role: groupMember.role,
    })
    .from(groupMember)
    .where(
      and(isActiveIn(groupId), inArray(groupMember.id, [actorId, targetId]))
    )
    .orderBy(asc(groupMember.id))
    .for("update")
}

async function selectMembers(
  db: Database | Transaction,
  condition: SQL | undefined
): Promise<Member[]> {
  const rows = await db
    .select({
      id: groupMember.id,
      name: user.name,
      role: groupMember.role,
      player: {
        id: player.id,
        name: player.name,
        nickname: player.nickname,
        avatarKey: player.avatarKey,
      },
    })
    .from(groupMember)
    .innerJoin(user, eq(user.id, groupMember.userId))
    .leftJoin(
      player,
      and(
        eq(player.groupId, groupMember.groupId),
        eq(player.userId, groupMember.userId)
      )
    )
    .where(condition)
  return rows.map((row) => ({
    ...row,
    name: fromFirstVisible(row.name) || null,
  }))
}

function isActiveIn(groupId: string): SQL | undefined {
  return and(eq(groupMember.groupId, groupId), eq(groupMember.status, "active"))
}
