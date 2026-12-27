import { and, asc, eq, inArray, sql, type SQL } from "drizzle-orm"
import {
  lockAccount,
  readGroupOwnership,
} from "../../../db/account-ownership.js"
import type { Database } from "../../../db/database.js"
import { isLockTimeout } from "../../../db/postgres-error.js"
import {
  groupAuditLog,
  groupMember,
  player,
  user,
} from "../../../db/schema/index.js"
import type { GroupOwnership } from "../../../kernel/group-ownership.js"
import type { GroupRole } from "../../../kernel/group-role.js"
import type {
  MemberActionRef,
  MemberRecord,
  MemberRepository,
  MembersInAction,
  MembersInTransfer,
} from "../application/ports/member-repository.js"
import type { MemberAuditEntry } from "../domain/member-audit.js"
import { MembersBusyError } from "../domain/member-errors.js"
import type { Membership } from "../domain/member.js"

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0]

export class DrizzleMemberRepository implements MemberRepository {
  constructor(private readonly db: Database) {}

  list(groupId: string): Promise<MemberRecord[]> {
    return selectMembers(this.db, isActiveIn(groupId))
  }

  act<Result>(
    ref: MemberActionRef,
    work: (members: MembersInAction) => Promise<Result>
  ): Promise<Result> {
    return this.takingTurns(async (tx) => {
      const { actor, target } = await lockParties(tx, ref)
      return work(new DrizzleMembersInAction(tx, ref.groupId, actor, target))
    })
  }

  transfer<Result>(
    ref: MemberActionRef,
    work: (members: MembersInTransfer) => Promise<Result>
  ): Promise<Result> {
    return this.takingTurns(async (tx) => {
      const isTargetHeld = await lockAccounts(tx, ref)
      const { actor, target } = await lockParties(tx, ref)
      return work(
        new DrizzleMembersInTransfer(
          tx,
          ref.groupId,
          actor,
          isTargetHeld ? target : null
        )
      )
    })
  }

  private async takingTurns<Result>(
    work: (tx: Transaction) => Promise<Result>
  ): Promise<Result> {
    try {
      return await this.db.transaction(async (tx) => {
        // Whoever waits holds a connection that the other groups need.
        await tx.execute(sql`set local lock_timeout = '1s'`)
        return work(tx)
      })
    } catch (error) {
      if (isLockTimeout(error)) throw new MembersBusyError()
      throw error
    }
  }
}

class DrizzleMembersInAction implements MembersInAction {
  constructor(
    protected readonly tx: Transaction,
    private readonly groupId: string,
    readonly actor: Membership | null,
    readonly target: Membership | null
  ) {}

  async find(memberId: string): Promise<MemberRecord> {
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

class DrizzleMembersInTransfer
  extends DrizzleMembersInAction
  implements MembersInTransfer
{
  readTargetOwnership(): Promise<GroupOwnership> {
    if (!this.target) throw new Error("Ownership without a target")
    return readGroupOwnership(this.tx, this.target.userId)
  }
}

/**
 * Accounts come before members: the foreign key cascades from the account to
 * the members, and the opposite order could wait in a circle. The log refers
 * to the account of the actor, so it is held here too.
 */
async function lockAccounts(
  tx: Transaction,
  { groupId, actorId, targetId }: MemberActionRef
): Promise<boolean> {
  const found = await tx
    .select({ id: groupMember.id, userId: groupMember.userId })
    .from(groupMember)
    .where(isOneOf(groupId, [actorId, targetId]))
  const target = found.find(({ id }) => id === targetId)
  const actor = found.find(({ id }) => id === actorId)
  const isTargetHeld =
    target !== undefined &&
    (await lockAccount(tx, target.userId, "no key update"))
  if (actor) await lockAccount(tx, actor.userId, "key share")
  return isTargetHeld
}

/** The fixed order keeps two actions from waiting for each other's rows. */
async function lockParties(
  tx: Transaction,
  { groupId, actorId, targetId }: MemberActionRef
): Promise<Pick<MembersInAction, "actor" | "target">> {
  const locked = await tx
    .select({
      id: groupMember.id,
      userId: groupMember.userId,
      role: groupMember.role,
    })
    .from(groupMember)
    .where(isOneOf(groupId, [actorId, targetId]))
    .orderBy(asc(groupMember.id))
    .for("update")
  const find = (memberId: string) =>
    locked.find(({ id }) => id === memberId) ?? null
  return { actor: find(actorId), target: find(targetId) }
}

function selectMembers(
  db: Database | Transaction,
  condition: SQL | undefined
): Promise<MemberRecord[]> {
  return db
    .select({
      id: groupMember.id,
      accountName: user.name,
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
}

function isOneOf(groupId: string, memberIds: string[]): SQL | undefined {
  return and(isActiveIn(groupId), inArray(groupMember.id, memberIds))
}

function isActiveIn(groupId: string): SQL | undefined {
  return and(eq(groupMember.groupId, groupId), eq(groupMember.status, "active"))
}
