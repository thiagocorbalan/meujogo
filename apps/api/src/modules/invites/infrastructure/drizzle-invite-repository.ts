import { and, eq, isNull, notExists } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import {
  group,
  groupMember,
  groupRules,
  invite,
  player,
  user,
} from "../../../db/schema/index.js"
import type { GroupRole } from "../../../kernel/group-role.js"
import type {
  ActorRef,
  InviteInReplacement,
  InviteRepository,
  PersonInGroup,
  RulesToAccept,
} from "../application/ports/invite-repository.js"
import type { ClaimablePlayer } from "../domain/claimable-player.js"
import type { InviteAuditEntry } from "../domain/invite-audit.js"
import type { FoundInvite, Invite } from "../domain/invite.js"
import type { Participation } from "../domain/participation.js"
import {
  CLAIMABLE_PLAYER_COLUMNS,
  INVITED_GROUP_COLUMNS,
  hasPlayer,
  isMembershipOf,
  recordInGroup,
} from "./invite-queries.js"
import { inviteTransaction, type Transaction } from "./invite-transaction.js"

export class DrizzleInviteRepository implements InviteRepository {
  constructor(private readonly db: Database) {}

  async findOf(groupId: string): Promise<Invite | null> {
    const [found] = await this.db
      .select({ token: invite.token, expiresAt: invite.expiresAt })
      .from(invite)
      .where(eq(invite.groupId, groupId))
    return found ?? null
  }

  async findByToken(token: string): Promise<FoundInvite | null> {
    const [found] = await this.db
      .select({ expiresAt: invite.expiresAt, group: INVITED_GROUP_COLUMNS })
      .from(invite)
      .innerJoin(group, eq(group.id, invite.groupId))
      .where(eq(invite.token, token))
    return found ?? null
  }

  async findParticipation(
    person: PersonInGroup
  ): Promise<Participation | null> {
    const [found] = await this.db
      .select({ memberId: groupMember.id, status: groupMember.status })
      .from(groupMember)
      .where(isMembershipOf(person))
    return found
      ? { ...found, hasPlayer: await hasPlayer(this.db, person) }
      : null
  }

  listClaimablePlayers(groupId: string): Promise<ClaimablePlayer[]> {
    const requests = this.db
      .select({ id: groupMember.id })
      .from(groupMember)
      .where(eq(groupMember.requestedPlayerId, player.id))
    return this.db
      .select(CLAIMABLE_PLAYER_COLUMNS)
      .from(player)
      .where(
        and(
          eq(player.groupId, groupId),
          isNull(player.userId),
          notExists(requests)
        )
      )
  }

  async findRules(groupId: string): Promise<RulesToAccept | null> {
    const [found] = await this.db
      .select({ contentMd: groupRules.contentMd, version: groupRules.version })
      .from(groupRules)
      .where(eq(groupRules.groupId, groupId))
    return found ?? null
  }

  replace<Result>(
    actor: ActorRef,
    work: (invite: InviteInReplacement) => Promise<Result>
  ): Promise<Result> {
    return inviteTransaction(this.db, async (tx) => {
      await lockAccount(tx, actor.userId)
      const actorRole = await lockRole(tx, actor)
      return work(new DrizzleInviteInReplacement(tx, actor, actorRole))
    })
  }
}

class DrizzleInviteInReplacement implements InviteInReplacement {
  constructor(
    private readonly tx: Transaction,
    private readonly actor: ActorRef,
    readonly actorRole: GroupRole | null
  ) {}

  async save({ token, expiresAt }: Invite): Promise<void> {
    const saved = { token, expiresAt, createdBy: this.actor.userId }
    await this.tx
      .insert(invite)
      .values({ groupId: this.actor.groupId, ...saved })
      .onConflictDoUpdate({ target: invite.groupId, set: saved })
  }

  record(entry: InviteAuditEntry): Promise<void> {
    return recordInGroup(this.tx, this.actor, entry)
  }
}

async function lockAccount(tx: Transaction, userId: string): Promise<void> {
  await tx
    .select({ id: user.id })
    .from(user)
    .where(eq(user.id, userId))
    .for("key share")
}

async function lockRole(
  tx: Transaction,
  { groupId, memberId }: ActorRef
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
