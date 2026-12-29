import { randomUUID } from "node:crypto"
import { UnauthenticatedError } from "../kernel/domain-error.js"
import type { GroupRole } from "../kernel/group-role.js"
import type {
  EntryInProgress,
  EntryRef,
  EntryRepository,
} from "../modules/invites/application/ports/entry-repository.js"
import type {
  ActorRef,
  InviteInReplacement,
  InviteRepository,
  PersonInGroup,
} from "../modules/invites/application/ports/invite-repository.js"
import type {
  AnswerInProgress,
  AnswerRef,
  JoinRequestRecord,
  JoinRequestRepository,
} from "../modules/invites/application/ports/join-request-repository.js"
import type {
  ClaimablePlayer,
  NewcomerPlayer,
} from "../modules/invites/domain/claimable-player.js"
import type { InviteAuditEntry } from "../modules/invites/domain/invite-audit.js"
import { InviteBusyError } from "../modules/invites/domain/invite-errors.js"
import type { FoundInvite, Invite } from "../modules/invites/domain/invite.js"
import type { InvitedGroup } from "../modules/invites/domain/invited-group.js"
import type { RequestedChoice } from "../modules/invites/domain/join-choice.js"
import type { MyJoinRequest } from "../modules/invites/domain/join-request.js"
import type {
  MemberStatus,
  Participation,
} from "../modules/invites/domain/participation.js"
import { rulesToAccept } from "../modules/invites/domain/rules-to-accept.js"

export interface GroupRow extends InvitedGroup {
  requiresApproval: boolean
  initialElo: number
  rules: { contentMd: string; version: number } | null
  invite: Invite | null
}

export interface MemberRow {
  id: string
  groupId: string
  userId: string
  role: GroupRole
  status: MemberStatus
  rulesSeenVersion: number | null
  choice: RequestedChoice | null
  createdAt: Date
}

export interface PlayerRow extends ClaimablePlayer {
  groupId: string
  userId: string | null
  elo: number
  skill: string
  status: string
}

interface State {
  accounts: Record<string, { name: string; email: string }>
  groups: GroupRow[]
  members: MemberRow[]
  players: PlayerRow[]
  acks: { memberId: string; version: number }[]
  log: (InviteAuditEntry & { groupId: string; actorId: string })[]
}

/** Leaks the rows on purpose: the schemas of the answers are what must hold them back. */
export class InMemoryInvites
  implements InviteRepository, EntryRepository, JoinRequestRepository
{
  state: State = {
    accounts: {},
    groups: [],
    members: [],
    players: [],
    acks: [],
    log: [],
  }
  isBusy = false
  /** What another request does before the locks are taken. */
  beforeLock: () => void = () => undefined
  readonly tokensLookedUp: string[] = []

  account(id: string, name = `Conta ${id}`): void {
    this.state.accounts[id] = { name, email: `${id}@example.com` }
  }

  group(id: string): GroupRow {
    return found(this.state.groups.find((row) => row.id === id))
  }

  addGroup(slug: string, extra: Partial<GroupRow> = {}): GroupRow {
    const row: GroupRow = {
      id: randomUUID(),
      slug,
      name: `Grupo ${slug}`,
      emblemKey: "emblem.webp",
      accentColor: "#2E0B57",
      suspendedAt: null,
      closedAt: null,
      requiresApproval: false,
      initialElo: 1000,
      rules: null,
      invite: null,
      ...extra,
    }
    this.state.groups.push(row)
    return row
  }

  addMember(
    groupId: string,
    userId: string,
    extra: Partial<MemberRow> = {}
  ): MemberRow {
    const row: MemberRow = {
      id: randomUUID(),
      groupId,
      userId,
      role: "player",
      status: "active",
      rulesSeenVersion: null,
      choice: null,
      createdAt: new Date(),
      ...extra,
    }
    this.state.members.push(row)
    return row
  }

  addPlayer(
    groupId: string,
    name: string,
    extra: Partial<PlayerRow> = {}
  ): PlayerRow {
    const row: PlayerRow = {
      id: randomUUID(),
      groupId,
      userId: null,
      name,
      nickname: null,
      position: "outfield",
      avatarKey: null,
      elo: 1200,
      skill: "high",
      status: "active",
      ...extra,
    }
    this.state.players.push(row)
    return row
  }

  member(groupId: string, userId: string): MemberRow | null {
    return (
      this.state.members.find(
        (row) => row.groupId === groupId && row.userId === userId
      ) ?? null
    )
  }

  player(id: string): PlayerRow {
    return found(this.state.players.find((row) => row.id === id))
  }

  snapshot(): State {
    return structuredClone(this.state)
  }

  async findOf(groupId: string): Promise<Invite | null> {
    return this.group(groupId).invite
  }

  async findByToken(token: string): Promise<FoundInvite | null> {
    this.tokensLookedUp.push(token)
    const group = this.state.groups.find((row) => row.invite?.token === token)
    return group?.invite
      ? { expiresAt: group.invite.expiresAt, group: structuredClone(group) }
      : null
  }

  async findParticipation({
    groupId,
    userId,
  }: PersonInGroup): Promise<Participation | null> {
    const member = this.member(groupId, userId)
    return (
      member && {
        memberId: member.id,
        status: member.status,
        hasPlayer: this.state.players.some(
          (row) => row.groupId === groupId && row.userId === userId
        ),
      }
    )
  }

  async listClaimablePlayers(groupId: string): Promise<ClaimablePlayer[]> {
    return this.state.players.filter(
      (row) => row.groupId === groupId && this.isFree(row)
    )
  }

  async findRules(groupId: string) {
    return rulesToAccept(this.group(groupId).rules)
  }

  replace<Result>(
    { groupId, memberId, userId }: ActorRef,
    work: (invite: InviteInReplacement) => Promise<Result>
  ): Promise<Result> {
    return this.transaction(() =>
      work({
        actorRole: this.activeRole(groupId, memberId),
        save: async (invite) => {
          this.group(groupId).invite = invite
        },
        record: this.recorder(groupId, userId),
      })
    )
  }

  enter<Result>(
    { token, userId }: EntryRef,
    work: (entry: EntryInProgress | null) => Promise<Result>
  ): Promise<Result> {
    return this.transaction(async () => {
      const account = this.state.accounts[userId]
      if (!account) throw new UnauthenticatedError()
      const invite = await this.findByToken(token)
      if (!invite) return work(null)
      const groupId = invite.group.id
      const person = { groupId, userId }
      const replaceMembership = (extra: Partial<MemberRow>) => {
        this.state.members = this.state.members.filter(
          (row) => row !== this.member(groupId, userId)
        )
        return this.addMember(groupId, userId, extra).id
      }
      return work({
        accountName: account.name,
        invite,
        participation: await this.findParticipation(person),
        findSettings: async () => this.group(groupId),
        findRulesVersion: async () =>
          rulesToAccept(this.group(groupId).rules)?.version ?? null,
        holdPlayer: async (playerId) =>
          this.state.players.some(
            (row) =>
              row.id === playerId && row.groupId === groupId && this.isFree(row)
          ),
        linkPlayer: async (playerId) => {
          this.player(playerId).userId = userId
        },
        createPlayer: async (player) => this.create(groupId, userId, player),
        addMember: async () => replaceMembership({ status: "active" }),
        addRequest: async (choice) =>
          replaceMembership({ status: "pending", choice }),
        acceptRules: async (memberId, version) => {
          this.state.acks.push({ memberId, version })
          const member = this.state.members.find((row) => row.id === memberId)
          found(member).rulesSeenVersion = version
        },
        record: this.recorder(groupId, userId),
      })
    })
  }

  async listOf(userId: string): Promise<MyJoinRequest[]> {
    return this.state.members.flatMap(({ status, groupId, ...row }) =>
      row.userId === userId && status !== "active"
        ? { ...row, status, group: this.group(groupId) }
        : []
    )
  }

  async listPending(groupId: string): Promise<JoinRequestRecord[]> {
    return this.state.members
      .filter((row) => row.groupId === groupId && row.status === "pending")
      .map((row) => {
        const { choice } = row
        if (!choice) throw new Error("Request without a choice")
        const account = found(this.state.accounts[row.userId])
        return {
          ...row,
          ...account,
          accountName: account.name,
          requestedAt: row.createdAt,
          choice:
            choice.kind === "existing"
              ? { kind: "existing", player: this.player(choice.playerId) }
              : choice,
        }
      })
  }

  answer<Result>(
    { groupId, memberId, userId: actorId, requestId }: AnswerRef,
    work: (answer: AnswerInProgress) => Promise<Result>
  ): Promise<Result> {
    return this.transaction(async () => {
      const request = this.state.members.find(
        (row) => row.groupId === groupId && row.id === requestId
      )
      return work({
        actorRole: this.activeRole(groupId, memberId),
        request: request ? { ...request } : null,
        findInitialElo: async () => this.group(groupId).initialElo,
        linkPlayer: async (playerId, userId) => {
          const player = this.player(playerId)
          if (player.userId) return false
          player.userId = userId
          return true
        },
        createPlayer: async (userId, player) =>
          this.create(groupId, userId, player),
        close: async (_id, status) => {
          Object.assign(found(request), { status, choice: null })
        },
        findPerson: async (userId) => ({
          email: found(this.state.accounts[userId]).email,
          group: this.group(groupId),
        }),
        record: this.recorder(groupId, actorId),
      })
    })
  }

  private activeRole(groupId: string, memberId: string): GroupRole | null {
    const actor = this.state.members.find(
      (row) => row.groupId === groupId && row.id === memberId
    )
    return actor?.status === "active" ? actor.role : null
  }

  private recorder(groupId: string, actorId: string) {
    return async (entry: InviteAuditEntry) => {
      this.state.log.push({ ...entry, groupId, actorId })
    }
  }

  private create(
    groupId: string,
    userId: string,
    player: NewcomerPlayer
  ): string {
    return this.addPlayer(groupId, player.name, { ...player, userId }).id
  }

  private async transaction<Result>(
    work: () => Promise<Result>
  ): Promise<Result> {
    if (this.isBusy) throw new InviteBusyError()
    this.beforeLock()
    const undo = this.restorePoint()
    try {
      return await work()
    } catch (error) {
      undo()
      throw error
    }
  }

  /** Gives back the same rows, so that a test can hold on to them. */
  private restorePoint(): () => void {
    const { groups, members, players, acks, log } = this.state
    const lists = [groups, members, players, acks, log] as object[][]
    const saved = lists.map((rows) => rows.map((row) => [row, { ...row }]))
    return () => {
      lists.forEach((rows, index) => {
        const before = (saved[index] ?? []) as [object, object][]
        const restored = before.map(([row, values]) =>
          Object.assign(row, values)
        )
        rows.splice(0, rows.length, ...restored)
      })
      this.state = { ...this.state, groups, members, players, acks, log }
    }
  }

  private isFree({ id, userId }: PlayerRow): boolean {
    const isRequested = this.state.members.some(
      ({ choice }) => choice?.kind === "existing" && choice.playerId === id
    )
    return userId === null && !isRequested
  }
}

function found<Row>(row: Row | null | undefined): Row {
  if (!row) throw new Error("No such row")
  return row
}
