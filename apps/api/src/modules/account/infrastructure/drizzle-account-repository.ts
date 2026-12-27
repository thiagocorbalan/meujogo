import {
  and,
  asc,
  count,
  eq,
  inArray,
  isNotNull,
  isNull,
  ne,
  or,
  sql,
  type Column,
  type SQL,
} from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { lockAccount } from "../../../db/account-ownership.js"
import type { Database } from "../../../db/database.js"
import { isDeadlock, isLockTimeout } from "../../../db/postgres-error.js"
import {
  account as signInAccount,
  adminAuditLog,
  group,
  groupAuditLog,
  groupMember,
  groupRules,
  groupSettings,
  invite,
  player,
  user,
  verification,
} from "../../../db/schema/index.js"
import { UnauthenticatedError } from "../../../kernel/domain-error.js"
import { toPlatformRole } from "../../../kernel/platform-role.js"
import type {
  AccountInDeletion,
  AccountPlayer,
  AccountRecord,
  AccountRepository,
} from "../application/ports/account-repository.js"
import {
  REMOVED_PLAYER_NAME,
  type OwnedGroup,
} from "../domain/account-deletion.js"
import { AccountBusyError } from "../domain/account-errors.js"

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0]
type Reader = Pick<Database, "select">

interface AccountRow {
  readonly id: string
  readonly email: string
  readonly role: string | null
}

const ACCOUNT_COLUMNS = { id: user.id, email: user.email, role: user.role }

const GROUP_COLUMNS = { id: group.id, slug: group.slug, name: group.name }

/** How the code plugin names the codes that it keeps for an address. */
const CODE_TYPES = ["sign-in", "email-verification", "forget-password"]

export class DrizzleAccountRepository implements AccountRepository {
  constructor(
    private readonly db: Database,
    private readonly now: () => Date
  ) {}

  async find(userId: string): Promise<AccountRecord | null> {
    const found = await findRow(this.db, userId)
    if (!found) return null
    const [google] = await this.db
      .select({ id: signInAccount.id })
      .from(signInAccount)
      .where(
        and(
          eq(signInAccount.userId, userId),
          eq(signInAccount.providerId, "google")
        )
      )
      .limit(1)
    return {
      id: found.id,
      email: found.email,
      signInMethod: google ? "google" : "email_code",
      players: await listPlayers(this.db, userId),
      isProtected: await isProtected(this.db, found),
      ownedGroups: await listOwnedGroups(this.db, userId),
    }
  }

  async delete<Result>(
    userId: string,
    work: (account: AccountInDeletion) => Promise<Result>
  ): Promise<Result> {
    try {
      return await this.db.transaction(async (tx) => {
        // Whoever waits holds a connection that the other accounts need.
        await tx.execute(sql`set local lock_timeout = '1s'`)
        const isHeld = await lockAccount(tx, userId, "update")
        const locked = isHeld && (await findRow(tx, userId))
        if (!locked) throw new UnauthenticatedError()
        await lockGroupsOf(tx, userId)
        return work(
          new DrizzleAccountInDeletion(
            tx,
            locked,
            await isProtected(tx, locked),
            // Whoever joins holds the invite until the membership is saved, so
            // with the invites locked nobody is left halfway in.
            await listOwnedGroups(tx, userId),
            this.now
          )
        )
      })
    } catch (error) {
      if (isLockTimeout(error) || isDeadlock(error)) {
        throw new AccountBusyError()
      }
      throw error
    }
  }
}

class DrizzleAccountInDeletion implements AccountInDeletion {
  constructor(
    private readonly tx: Transaction,
    private readonly account: AccountRow,
    readonly isProtected: boolean,
    readonly ownedGroups: readonly OwnedGroup[],
    private readonly now: () => Date
  ) {}

  async closeGroups(groupIds: readonly string[]): Promise<void> {
    await this.tx
      .update(group)
      .set({ closedAt: this.now() })
      .where(inArray(group.id, [...groupIds]))
    await this.tx
      .delete(groupMember)
      .where(
        and(
          inArray(groupMember.groupId, [...groupIds]),
          eq(groupMember.status, "pending")
        )
      )
  }

  async removePlayers(): Promise<readonly string[]> {
    const isTheirs = eq(player.userId, this.account.id)
    const photos = await this.tx
      .select({ avatarKey: player.avatarKey })
      .from(player)
      .where(isTheirs)
      .orderBy(asc(player.id))
      .for("update")
    await this.tx
      .update(player)
      .set({
        name: REMOVED_PLAYER_NAME,
        nickname: null,
        avatarKey: null,
        userId: null,
        status: "inactive",
        removedAt: this.now(),
      })
      .where(isTheirs)
    return photos.flatMap(({ avatarKey }) => avatarKey ?? [])
  }

  async erase(): Promise<void> {
    const { id, email } = this.account
    await this.tx
      .update(groupAuditLog)
      .set({ data: sql`${groupAuditLog.data} - 'userId'` })
      .where(sql`${groupAuditLog.data} ->> 'userId' = ${id}`)
    await this.tx
      .delete(verification)
      .where(
        or(
          inArray(verification.identifier, codeIdentifiers(email)),
          eq(verification.value, id),
          keepsInJson(verification.value, "userId", id)
        )
      )
    // The foreign keys take the sessions, the logins and the memberships along.
    await this.tx.delete(user).where(eq(user.id, id))
  }
}

/** Not every value is JSON, so it looks for the pair as `JSON.stringify` writes it. */
function keepsInJson(column: Column, key: string, value: string): SQL {
  const pair = JSON.stringify({ [key]: value }).slice(1, -1)
  return sql`strpos(${column}, ${pair}) > 0`
}

async function findRow(db: Reader, userId: string): Promise<AccountRow | null> {
  const [row] = await db
    .select(ACCOUNT_COLUMNS)
    .from(user)
    .where(eq(user.id, userId))
  return row ?? null
}

function codeIdentifiers(email: string): string[] {
  return CODE_TYPES.map((type) => `${type}-otp-${email.toLowerCase()}`)
}

/**
 * Members, invites, rules and settings, in this order and each by id, like
 * everyone else who holds more than one. The invites and the rules that only
 * name the account, of groups that it left, change with it.
 */
async function lockGroupsOf(tx: Transaction, userId: string): Promise<void> {
  const owned = await tx
    .select({ id: groupMember.groupId })
    .from(groupMember)
    .where(and(eq(groupMember.userId, userId), eq(groupMember.role, "owner")))
  const groupIds = owned.map(({ id }) => id)
  await tx
    .select({ id: groupMember.id })
    .from(groupMember)
    .where(
      or(eq(groupMember.userId, userId), inArray(groupMember.groupId, groupIds))
    )
    .orderBy(asc(groupMember.id))
    .for("update")
  await tx
    .select({ id: invite.groupId })
    .from(invite)
    .where(or(eq(invite.createdBy, userId), inArray(invite.groupId, groupIds)))
    .orderBy(asc(invite.groupId))
    .for("update")
  await tx
    .select({ id: groupRules.groupId })
    .from(groupRules)
    .where(
      or(
        eq(groupRules.updatedBy, userId),
        inArray(groupRules.groupId, groupIds)
      )
    )
    .orderBy(asc(groupRules.groupId))
    .for("update")
  await tx
    .select({ id: groupSettings.groupId })
    .from(groupSettings)
    .where(inArray(groupSettings.groupId, groupIds))
    .orderBy(asc(groupSettings.groupId))
    .for("update")
}

/** The admin log cannot change, so who is in it cannot leave. */
async function isProtected(
  db: Reader,
  { id, role }: AccountRow
): Promise<boolean> {
  if (toPlatformRole(role) === "superadmin") return true
  const [line] = await db
    .select({ id: adminAuditLog.id })
    .from(adminAuditLog)
    .where(eq(adminAuditLog.actorId, id))
    .limit(1)
  return line !== undefined
}

function listOwnedGroups(db: Reader, userId: string): Promise<OwnedGroup[]> {
  const other = alias(groupMember, "other")
  return db
    .select({
      ...GROUP_COLUMNS,
      isSuspended: sql<boolean>`${isNotNull(group.suspendedAt)}`,
      otherActiveMembers: count(other.id),
    })
    .from(groupMember)
    .innerJoin(group, eq(group.id, groupMember.groupId))
    .leftJoin(
      other,
      and(
        eq(other.groupId, group.id),
        eq(other.status, "active"),
        ne(other.userId, userId)
      )
    )
    .where(
      and(
        eq(groupMember.userId, userId),
        eq(groupMember.role, "owner"),
        isNull(group.closedAt)
      )
    )
    .groupBy(group.id)
    .orderBy(asc(group.name), asc(group.id))
}

function listPlayers(db: Reader, userId: string): Promise<AccountPlayer[]> {
  return db
    .select({
      group: GROUP_COLUMNS,
      player: {
        id: player.id,
        name: player.name,
        nickname: player.nickname,
        avatarKey: player.avatarKey,
      },
    })
    .from(player)
    .innerJoin(group, eq(group.id, player.groupId))
    .innerJoin(
      groupMember,
      and(
        eq(groupMember.groupId, player.groupId),
        eq(groupMember.userId, player.userId),
        eq(groupMember.status, "active")
      )
    )
    .where(
      and(
        eq(player.userId, userId),
        isNull(group.closedAt),
        isNull(group.suspendedAt)
      )
    )
    .orderBy(asc(group.name), asc(group.id))
}
