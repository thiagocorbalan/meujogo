import { and, asc, eq, like, or } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import {
  group,
  groupMember,
  groupSettings,
  player,
  season,
  venue,
} from "../../../db/schema/index.js"
import type { GroupAccess } from "../../../kernel/group-access.js"
import type { GroupRole } from "../../../kernel/group-role.js"
import type { GroupRepository } from "../application/ports/group-repository.js"
import type {
  GroupDetail,
  GroupSummary,
  NewGroup,
  OwnedGroup,
} from "../domain/group.js"

const GROUP_COLUMNS = { id: group.id, slug: group.slug, name: group.name }

type GroupRow = Pick<GroupSummary, keyof typeof GROUP_COLUMNS>

export class DrizzleGroupRepository implements GroupRepository {
  constructor(private readonly db: Database) {}

  async findTakenSlugs(base: string): Promise<ReadonlySet<string>> {
    const rows = await this.db
      .select({ slug: group.slug })
      .from(group)
      .where(or(eq(group.slug, base), like(group.slug, `${base}-%`)))
    return new Set(rows.map(({ slug }) => slug))
  }

  async findOwned(groupId: string): Promise<OwnedGroup | null> {
    const [row] = await this.db
      .select({ ...GROUP_COLUMNS, ownerId: groupMember.userId })
      .from(group)
      .leftJoin(
        groupMember,
        and(eq(groupMember.groupId, group.id), eq(groupMember.role, "owner"))
      )
      .where(eq(group.id, groupId))
    if (!row) return null
    const { ownerId, ...found } = row
    return { ownerId, group: toSummary(found, "owner") }
  }

  create(newGroup: NewGroup): Promise<GroupSummary | null> {
    const { id, name, slug, plan, settings, ownerId } = newGroup
    return this.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(group)
        .values({ id, name, slug, ...plan })
        .onConflictDoNothing()
        .returning(GROUP_COLUMNS)
      if (!created) return null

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
      return toSummary(created, "owner")
    })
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
    return rows.map(({ role, ...row }) => toSummary(row, role))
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
    return { ...toSummary(row.group, role), season: row.season }
  }
}

function toSummary(row: GroupRow, role: GroupRole): GroupSummary {
  return { ...row, role, emblemUrl: null, accentColor: null }
}
