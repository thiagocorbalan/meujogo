import { and, count, eq, isNull } from "drizzle-orm"
import {
  DEFAULT_MAX_GROUPS_OWNED,
  type GroupOwnership,
} from "../kernel/group-ownership.js"
import type { Database } from "./database.js"
import { accountLimit, group, groupMember, user } from "./schema/index.js"

type Reader = Pick<Database, "select">

/**
 * `no key update` makes who changes the groups of the account take turns;
 * `key share` only keeps the account from being deleted; `update` is of who
 * deletes it, and waits for the other two.
 */
export async function lockAccount(
  tx: Reader,
  userId: string,
  strength: "update" | "no key update" | "key share"
): Promise<boolean> {
  const locked = await tx
    .select({ id: user.id })
    .from(user)
    .where(eq(user.id, userId))
    .for(strength)
  return locked.length > 0
}

/** To decide by it, lock the account first. */
export async function readGroupOwnership(
  db: Reader,
  userId: string
): Promise<GroupOwnership> {
  const [owned] = await db
    .select({ total: count() })
    .from(groupMember)
    .innerJoin(group, eq(group.id, groupMember.groupId))
    .where(
      and(
        eq(groupMember.userId, userId),
        eq(groupMember.role, "owner"),
        isNull(group.suspendedAt),
        isNull(group.closedAt)
      )
    )
  const [limit] = await db
    .select({ maxGroupsOwned: accountLimit.maxGroupsOwned })
    .from(accountLimit)
    .where(eq(accountLimit.userId, userId))
  return {
    ownedGroups: owned?.total ?? 0,
    maxGroupsOwned: limit?.maxGroupsOwned ?? DEFAULT_MAX_GROUPS_OWNED,
  }
}
