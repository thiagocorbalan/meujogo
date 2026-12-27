import {
  TransactionRollbackError,
  and,
  asc,
  eq,
  like,
  or,
  sql,
  type AnyColumn,
} from "drizzle-orm"
import {
  lockAccount,
  readGroupOwnership,
} from "../../../db/account-ownership.js"
import type { Database } from "../../../db/database.js"
import { isLockTimeout } from "../../../db/postgres-error.js"
import {
  group,
  groupMember,
  groupSettings,
  groupSlugHistory,
  player,
  season,
  venue,
} from "../../../db/schema/index.js"
import { UnauthenticatedError } from "../../../kernel/domain-error.js"
import type { GroupAccess } from "../../../kernel/group-access.js"
import type { GroupOwnership } from "../../../kernel/group-ownership.js"
import type {
  GroupRepository,
  OwnerInCreation,
} from "../application/ports/group-repository.js"
import { GroupsBusyError } from "../domain/create-group-errors.js"
import type {
  GroupDetail,
  GroupSummary,
  NewGroup,
  OwnedGroup,
} from "../domain/group.js"
import { GROUP_COLUMNS } from "./group-columns.js"

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0]

export class DrizzleGroupRepository implements GroupRepository {
  constructor(private readonly db: Database) {}

  async createAs<Result>(
    ownerId: string,
    work: (owner: OwnerInCreation) => Promise<Result>
  ): Promise<Result> {
    try {
      return await this.db.transaction(async (tx) => {
        // Whoever waits holds a connection that the other accounts need.
        await tx.execute(sql`set local lock_timeout = '1s'`)
        const exists = await lockAccount(tx, ownerId, "no key update")
        if (!exists) throw new UnauthenticatedError()
        return work(new DrizzleOwnerInCreation(tx, ownerId))
      })
    } catch (error) {
      if (isLockTimeout(error)) throw new GroupsBusyError()
      throw error
    }
  }

  async listByMember(userId: string): Promise<GroupSummary[]> {
    const rows = await this.db
      .select({ ...GROUP_COLUMNS, role: groupMember.role })
      .from(groupMember)
      .innerJoin(group, eq(groupMember.groupId, group.id))
      .where(
        and(eq(groupMember.userId, userId), eq(groupMember.status, "active"))
      )
      .orderBy(asc(groupMember.createdAt), asc(group.id))
    return rows
  }

  async findDetail({ groupId, role }: GroupAccess): Promise<GroupDetail> {
    const [row] = await this.db
      .select({
        group: GROUP_COLUMNS,
        season: { id: season.id, name: season.name, startsOn: season.startsOn },
      })
      .from(group)
      .innerJoin(season, eq(season.groupId, group.id))
      .where(and(eq(group.id, groupId), eq(season.status, "open")))
    if (!row) throw new Error("Group without an open season")
    return { ...row.group, role, season: row.season }
  }
}

class DrizzleOwnerInCreation implements OwnerInCreation {
  constructor(
    private readonly tx: Transaction,
    private readonly ownerId: string
  ) {}

  readOwnership(): Promise<GroupOwnership> {
    return readGroupOwnership(this.tx, this.ownerId)
  }

  async findTakenSlugs(base: string): Promise<ReadonlySet<string>> {
    const isTaken = (slug: AnyColumn) =>
      or(eq(slug, base), like(slug, `${base}-%`))
    const rows = await this.tx
      .select({ slug: group.slug })
      .from(group)
      .where(isTaken(group.slug))
      .union(
        this.tx
          .select({ slug: groupSlugHistory.slug })
          .from(groupSlugHistory)
          .where(isTaken(groupSlugHistory.slug))
      )
    return new Set(rows.map(({ slug }) => slug))
  }

  async findOwned(groupId: string): Promise<OwnedGroup | null> {
    const [row] = await this.tx
      .select({ ...GROUP_COLUMNS, ownerId: groupMember.userId })
      .from(group)
      .leftJoin(
        groupMember,
        and(eq(groupMember.groupId, group.id), eq(groupMember.role, "owner"))
      )
      .where(eq(group.id, groupId))
    if (!row) return null
    const { ownerId, ...found } = row
    return { ownerId, group: { ...found, role: "owner" } }
  }

  async create(newGroup: NewGroup): Promise<GroupSummary | null> {
    try {
      return await this.createWhole(newGroup)
    } catch (error) {
      if (error instanceof TransactionRollbackError) return null
      throw error
    }
  }

  private createWhole(newGroup: NewGroup): Promise<GroupSummary> {
    const { id, name, slug, plan, settings, ownerId } = newGroup
    return this.tx.transaction(async (tx) => {
      const [created] = await tx
        .insert(group)
        .values({ id, name, slug, ...plan })
        .onConflictDoNothing()
        .returning(GROUP_COLUMNS)
      // Read after the insert, which waits for a group that is leaving this slug.
      if (!created || (await isOldSlug(tx, slug))) return tx.rollback()

      const groupId = created.id
      await tx.insert(groupSettings).values({ groupId, ...settings })
      await tx
        .insert(season)
        .values({ groupId, ...newGroup.season, status: "open" })
      await tx
        .insert(groupMember)
        .values({ groupId, userId: ownerId, role: "owner", status: "active" })
      await tx
        .insert(player)
        .values({ groupId, userId: ownerId, ...newGroup.ownerPlayer })
      await tx.insert(venue).values({ groupId, ...newGroup.venue })
      return { ...created, role: "owner" }
    })
  }
}

async function isOldSlug(tx: Transaction, slug: string): Promise<boolean> {
  const found = await tx
    .select({ slug: groupSlugHistory.slug })
    .from(groupSlugHistory)
    .where(eq(groupSlugHistory.slug, slug))
  return found.length > 0
}
