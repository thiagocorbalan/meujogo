import { and, asc, eq, inArray, isNull, ne, or, type SQL } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import {
  group,
  groupMember,
  groupSettings,
  player,
  user,
} from "../../../db/schema/index.js"
import type { GroupRole } from "../../../kernel/group-role.js"
import type { AnsweredPerson } from "../application/ports/join-answer-notice.js"
import type {
  AnswerInProgress,
  AnswerRef,
  JoinRequestRecord,
  JoinRequestRepository,
} from "../application/ports/join-request-repository.js"
import type {
  NewcomerPlayer,
  PlayerPosition,
} from "../domain/claimable-player.js"
import type { InviteAuditEntry } from "../domain/invite-audit.js"
import type { RequestedChoice } from "../domain/join-choice.js"
import type { MyJoinRequest, StoredRequest } from "../domain/join-request.js"
import {
  CLAIMABLE_PLAYER_COLUMNS,
  INVITED_GROUP_COLUMNS,
  createLinkedPlayer,
  isPlayerOf,
  recordInGroup,
} from "./invite-queries.js"
import { inviteTransaction, type Transaction } from "./invite-transaction.js"

export class DrizzleJoinRequestRepository implements JoinRequestRepository {
  constructor(private readonly db: Database) {}

  async listOf(userId: string): Promise<MyJoinRequest[]> {
    const rows = await this.db
      .select({ status: groupMember.status, group: INVITED_GROUP_COLUMNS })
      .from(groupMember)
      .innerJoin(group, eq(group.id, groupMember.groupId))
      .where(
        and(eq(groupMember.userId, userId), ne(groupMember.status, "active"))
      )
      .orderBy(asc(groupMember.createdAt), asc(groupMember.id))
    return rows.flatMap(({ status, group }) =>
      status === "active" ? [] : { status, group }
    )
  }

  async listPending(groupId: string): Promise<JoinRequestRecord[]> {
    const rows = await this.db
      .select({
        id: groupMember.id,
        accountName: user.name,
        requestedAt: groupMember.createdAt,
        name: groupMember.requestedName,
        position: groupMember.requestedPosition,
        player: CLAIMABLE_PLAYER_COLUMNS,
      })
      .from(groupMember)
      .innerJoin(user, eq(user.id, groupMember.userId))
      .leftJoin(
        player,
        and(
          eq(player.groupId, groupMember.groupId),
          eq(player.id, groupMember.requestedPlayerId)
        )
      )
      .where(
        and(eq(groupMember.groupId, groupId), eq(groupMember.status, "pending"))
      )
      .orderBy(asc(groupMember.createdAt), asc(groupMember.id))
    return rows.map(({ name, position, player, ...request }) => ({
      ...request,
      choice: player
        ? { kind: "existing", player }
        : { kind: "new", ...newcomerOf(name, position) },
    }))
  }

  answer<Result>(
    ref: AnswerRef,
    work: (answer: AnswerInProgress) => Promise<Result>
  ): Promise<Result> {
    return inviteTransaction(this.db, async (tx) => {
      await lockAccounts(tx, ref)
      const rows = await lockMembers(tx, ref)
      const actor = rows.find(({ id }) => id === ref.memberId)
      const request = rows.find(({ id }) => id === ref.requestId)
      return work(
        new DrizzleAnswerInProgress(
          tx,
          ref,
          actor?.status === "active" ? actor.role : null,
          request ? toStoredRequest(request) : null
        )
      )
    })
  }
}

class DrizzleAnswerInProgress implements AnswerInProgress {
  constructor(
    private readonly tx: Transaction,
    private readonly ref: AnswerRef,
    readonly actorRole: GroupRole | null,
    readonly request: StoredRequest | null
  ) {}

  async findInitialElo(): Promise<number> {
    const [settings] = await this.tx
      .select({ initialElo: groupSettings.initialElo })
      .from(groupSettings)
      .where(eq(groupSettings.groupId, this.ref.groupId))
    if (!settings) throw new Error("Group without settings")
    return settings.initialElo
  }

  async linkPlayer(playerId: string, userId: string): Promise<boolean> {
    const linked = await this.tx
      .update(player)
      .set({ userId })
      .where(
        and(
          isPlayerOf(this.ref.groupId, playerId),
          isNull(player.userId),
          isNull(player.removedAt)
        )
      )
      .returning({ id: player.id })
    return linked.length > 0
  }

  createPlayer(userId: string, newcomer: NewcomerPlayer): Promise<string> {
    const person = { groupId: this.ref.groupId, userId }
    return createLinkedPlayer(this.tx, person, newcomer)
  }

  async close(requestId: string, status: "active" | "declined"): Promise<void> {
    await this.tx
      .update(groupMember)
      .set({
        status,
        requestedPlayerId: null,
        requestedName: null,
        requestedPosition: null,
      })
      .where(
        and(
          eq(groupMember.groupId, this.ref.groupId),
          eq(groupMember.id, requestId)
        )
      )
  }

  async findPerson(userId: string): Promise<AnsweredPerson> {
    const [person] = await this.tx
      .select({
        email: user.email,
        group: { name: group.name, slug: group.slug },
      })
      .from(user)
      .innerJoin(group, eq(group.id, this.ref.groupId))
      .where(eq(user.id, userId))
    if (!person) throw new Error("Request without an account")
    return person
  }

  record(entry: InviteAuditEntry): Promise<void> {
    return recordInGroup(this.tx, this.ref, entry)
  }
}

/** Deleting an account locks it before the members and the player, so it comes first here too. */
async function lockAccounts(tx: Transaction, ref: AnswerRef): Promise<void> {
  const requester = tx
    .select({ userId: groupMember.userId })
    .from(groupMember)
    .where(isOneOf(ref.groupId, [ref.requestId]))
  await tx
    .select({ id: user.id })
    .from(user)
    .where(or(eq(user.id, ref.userId), inArray(user.id, requester)))
    .orderBy(asc(user.id))
    .for("key share")
}

/**
 * The fixed order keeps two answers from waiting for each other's rows.
 * Not `for update`: deleting the requested player holds it and then reads the request.
 */
function lockMembers(
  tx: Transaction,
  { groupId, memberId, requestId }: AnswerRef
) {
  return tx
    .select({
      id: groupMember.id,
      userId: groupMember.userId,
      role: groupMember.role,
      status: groupMember.status,
      playerId: groupMember.requestedPlayerId,
      name: groupMember.requestedName,
      position: groupMember.requestedPosition,
    })
    .from(groupMember)
    .where(isOneOf(groupId, [memberId, requestId]))
    .orderBy(asc(groupMember.id))
    .for("no key update")
}

function isOneOf(groupId: string, ids: string[]): SQL | undefined {
  return and(eq(groupMember.groupId, groupId), inArray(groupMember.id, ids))
}

type LockedMember = Awaited<ReturnType<typeof lockMembers>>[number]

function toStoredRequest({
  id,
  userId,
  status,
  playerId,
  name,
  position,
}: LockedMember): StoredRequest {
  return {
    id,
    userId,
    status,
    choice: status === "pending" ? choiceOf(playerId, name, position) : null,
  }
}

function choiceOf(
  playerId: string | null,
  name: string | null,
  position: PlayerPosition | null
): RequestedChoice {
  return playerId
    ? { kind: "existing", playerId }
    : { kind: "new", ...newcomerOf(name, position) }
}

function newcomerOf(name: string | null, position: PlayerPosition | null) {
  if (name === null || !position) throw new Error("Request without a choice")
  return { name, position }
}
