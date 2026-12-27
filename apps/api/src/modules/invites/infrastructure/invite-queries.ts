import { and, eq, type SQL } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import {
  group,
  groupAuditLog,
  groupMember,
  player,
} from "../../../db/schema/index.js"
import type { PersonInGroup } from "../application/ports/invite-repository.js"
import type { NewcomerPlayer } from "../domain/claimable-player.js"
import type { InviteAuditEntry } from "../domain/invite-audit.js"
import type { Transaction } from "./invite-transaction.js"

export const INVITED_GROUP_COLUMNS = {
  id: group.id,
  slug: group.slug,
  name: group.name,
  emblemKey: group.emblemKey,
  accentColor: group.accentColor,
  suspendedAt: group.suspendedAt,
  closedAt: group.closedAt,
}

export const CLAIMABLE_PLAYER_COLUMNS = {
  id: player.id,
  name: player.name,
  nickname: player.nickname,
  position: player.position,
  avatarKey: player.avatarKey,
}

export async function hasPlayer(
  db: Database | Transaction,
  { groupId, userId }: PersonInGroup
): Promise<boolean> {
  const found = await db
    .select({ id: player.id })
    .from(player)
    .where(and(eq(player.groupId, groupId), eq(player.userId, userId)))
  return found.length > 0
}

export async function createLinkedPlayer(
  tx: Transaction,
  person: PersonInGroup,
  newcomer: NewcomerPlayer
): Promise<string> {
  const [created] = await tx
    .insert(player)
    .values({ ...person, ...newcomer })
    .returning({ id: player.id })
  if (!created) throw new Error("Player was not created")
  return created.id
}

export async function recordInGroup(
  tx: Transaction,
  { groupId, userId }: PersonInGroup,
  { action, targetId, data }: InviteAuditEntry
): Promise<void> {
  await tx
    .insert(groupAuditLog)
    .values({ groupId, actorId: userId, action, targetId, data })
}

export function isMembershipOf({
  groupId,
  userId,
}: PersonInGroup): SQL | undefined {
  return and(eq(groupMember.groupId, groupId), eq(groupMember.userId, userId))
}

export function isPlayerOf(groupId: string, playerId: string): SQL | undefined {
  return and(eq(player.groupId, groupId), eq(player.id, playerId))
}
