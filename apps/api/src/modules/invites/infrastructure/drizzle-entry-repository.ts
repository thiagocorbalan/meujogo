import { and, eq } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import {
  group,
  groupMember,
  groupRules,
  groupSettings,
  invite,
  player,
  rulesAck,
  user,
} from "../../../db/schema/index.js"
import { UnauthenticatedError } from "../../../kernel/domain-error.js"
import type {
  EntryInProgress,
  EntryRef,
  EntryRepository,
  EntrySettings,
} from "../application/ports/entry-repository.js"
import type { PersonInGroup } from "../application/ports/invite-repository.js"
import type { NewcomerPlayer } from "../domain/claimable-player.js"
import type { InviteAuditEntry } from "../domain/invite-audit.js"
import type { FoundInvite } from "../domain/invite.js"
import type { RequestedChoice } from "../domain/join-choice.js"
import type { Participation } from "../domain/participation.js"
import { rulesToAccept } from "../domain/rules-to-accept.js"
import {
  INVITED_GROUP_COLUMNS,
  createLinkedPlayer,
  hasPlayer,
  isMembershipOf,
  isPlayerOf,
  recordInGroup,
} from "./invite-queries.js"
import { inviteTransaction, type Transaction } from "./invite-transaction.js"

export class DrizzleEntryRepository implements EntryRepository {
  constructor(private readonly db: Database) {}

  enter<Result>(
    { token, userId }: EntryRef,
    work: (entry: EntryInProgress | null) => Promise<Result>
  ): Promise<Result> {
    return inviteTransaction(this.db, async (tx) => {
      const accountName = await lockAccount(tx, userId)
      const groupId = await findGroupId(tx, token)
      if (!groupId) return work(null)
      const person = { groupId, userId }
      const participation = await lockParticipation(tx, person)
      const found = await lockInvite(tx, token)
      return work(
        new DrizzleEntryInProgress(tx, person, {
          accountName,
          participation,
          invite: found,
        })
      )
    })
  }
}

type LockedEntry = Pick<
  EntryInProgress,
  "accountName" | "participation" | "invite"
>

class DrizzleEntryInProgress implements EntryInProgress {
  readonly accountName: string
  readonly participation: Participation | null
  readonly invite: FoundInvite | null

  constructor(
    private readonly tx: Transaction,
    private readonly person: PersonInGroup,
    locked: LockedEntry
  ) {
    this.accountName = locked.accountName
    this.participation = locked.participation
    this.invite = locked.invite
  }

  async findSettings(): Promise<EntrySettings> {
    const [settings] = await this.tx
      .select({
        requiresApproval: groupSettings.requiresApproval,
        initialElo: groupSettings.initialElo,
      })
      .from(groupSettings)
      .where(eq(groupSettings.groupId, this.person.groupId))
      .for("share")
    if (!settings) throw new Error("Group without settings")
    return settings
  }

  async findRulesVersion(): Promise<number | null> {
    const [found] = await this.tx
      .select({ contentMd: groupRules.contentMd, version: groupRules.version })
      .from(groupRules)
      .where(eq(groupRules.groupId, this.person.groupId))
      .for("share")
    return rulesToAccept(found)?.version ?? null
  }

  async holdPlayer(playerId: string): Promise<boolean> {
    const [locked] = await this.tx
      .select({ userId: player.userId, removedAt: player.removedAt })
      .from(player)
      .where(isPlayerOf(this.person.groupId, playerId))
      .for("update")
    if (!locked || locked.userId !== null || locked.removedAt) return false
    // Read after the lock, so that it sees whoever held the player before.
    const requests = await this.tx
      .select({ id: groupMember.id })
      .from(groupMember)
      .where(eq(groupMember.requestedPlayerId, playerId))
    return requests.length === 0
  }

  async linkPlayer(playerId: string): Promise<void> {
    await this.tx
      .update(player)
      .set({ userId: this.person.userId })
      .where(isPlayerOf(this.person.groupId, playerId))
  }

  createPlayer(newcomer: NewcomerPlayer): Promise<string> {
    return createLinkedPlayer(this.tx, this.person, newcomer)
  }

  addMember(): Promise<string> {
    return this.replaceMembership({ status: "active" })
  }

  addRequest(choice: RequestedChoice): Promise<string> {
    return this.replaceMembership({
      status: "pending",
      ...(choice.kind === "existing"
        ? { requestedPlayerId: choice.playerId }
        : {
            requestedName: choice.name,
            requestedPosition: choice.position,
          }),
    })
  }

  async acceptRules(memberId: string, version: number): Promise<void> {
    const { groupId } = this.person
    await this.tx
      .insert(rulesAck)
      .values({ groupId, memberId, version, acceptedAt: new Date() })
    await this.tx
      .update(groupMember)
      .set({ rulesSeenVersion: version })
      .where(
        and(eq(groupMember.groupId, groupId), eq(groupMember.id, memberId))
      )
  }

  record(entry: InviteAuditEntry): Promise<void> {
    return recordInGroup(this.tx, this.person, entry)
  }

  /** A new id each time, so that an answer to an old request never reaches a new one. */
  private async replaceMembership(
    values: Partial<typeof groupMember.$inferInsert> &
      Pick<typeof groupMember.$inferInsert, "status">
  ): Promise<string> {
    await this.tx
      .delete(groupMember)
      .where(
        and(isMembershipOf(this.person), eq(groupMember.status, "declined"))
      )
    const [added] = await this.tx
      .insert(groupMember)
      .values({ ...this.person, role: "player", ...values })
      .returning({ id: groupMember.id })
    if (!added) throw new Error("Member was not added")
    return added.id
  }
}

/** Puts the requests of the same person in line. */
async function lockAccount(tx: Transaction, userId: string): Promise<string> {
  const [account] = await tx
    .select({ name: user.name })
    .from(user)
    .where(eq(user.id, userId))
    .for("no key update")
  if (!account) throw new UnauthenticatedError()
  return account.name
}

async function findGroupId(
  tx: Transaction,
  token: string
): Promise<string | null> {
  const [found] = await tx
    .select({ groupId: invite.groupId })
    .from(invite)
    .where(eq(invite.token, token))
  return found?.groupId ?? null
}

async function lockParticipation(
  tx: Transaction,
  person: PersonInGroup
): Promise<Participation | null> {
  const [member] = await tx
    .select({ memberId: groupMember.id, status: groupMember.status })
    .from(groupMember)
    .where(isMembershipOf(person))
    .for("update")
  return member ? { ...member, hasPlayer: await hasPlayer(tx, person) } : null
}

/** Whoever replaces the link waits for this entry, and the next one sees the change. */
async function lockInvite(
  tx: Transaction,
  token: string
): Promise<FoundInvite | null> {
  const [locked] = await tx
    .select({ groupId: invite.groupId, expiresAt: invite.expiresAt })
    .from(invite)
    .where(eq(invite.token, token))
    .for("share")
  if (!locked) return null
  const [found] = await tx
    .select(INVITED_GROUP_COLUMNS)
    .from(group)
    .where(eq(group.id, locked.groupId))
  return found ? { expiresAt: locked.expiresAt, group: found } : null
}
