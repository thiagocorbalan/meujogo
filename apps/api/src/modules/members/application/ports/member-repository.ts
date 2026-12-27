import type { GroupOwnership } from "../../../../kernel/group-ownership.js"
import type { GroupRole } from "../../../../kernel/group-role.js"
import type { MemberAuditEntry } from "../../domain/member-audit.js"
import type { Member, Membership } from "../../domain/member.js"

export const MEMBER_REPOSITORY = Symbol("MemberRepository")

/** A member as stored, with the name exactly as the account wrote it. */
export interface MemberRecord extends Omit<Member, "name"> {
  readonly accountName: string
}

/** Someone of the group acting on another member of it, or on themselves. */
export interface MemberActionRef {
  readonly groupId: string
  readonly actorId: string
  readonly targetId: string
}

/** The two sides of an action, while nobody else can change either. */
export interface MembersInAction {
  /** `null` means that the member is not active in the group anymore. */
  readonly actor: Membership | null
  /** `null` means that the group has no such active member. */
  readonly target: Membership | null
  find(memberId: string): Promise<MemberRecord>
  changeRole(memberId: string, role: GroupRole): Promise<void>
  delete(memberId: string): Promise<void>
  /** Keeps the player and returns its id, or `null` when the account has none. */
  unlinkPlayer(userId: string): Promise<string | null>
  /** Signed by the actor. */
  record(entry: MemberAuditEntry): Promise<void>
}

/** Also holds the account of the target, so that no other request changes what it owns. */
export interface MembersInTransfer extends MembersInAction {
  readTargetOwnership(): Promise<GroupOwnership>
}

export interface MemberRepository {
  /** Only the active ones, in no particular order. */
  list(groupId: string): Promise<MemberRecord[]>
  /**
   * Reads both sides again and holds them until the end, saved whole or not at all.
   * Throws `MembersBusyError` when the turn takes too long to come.
   */
  act<Result>(
    ref: MemberActionRef,
    work: (members: MembersInAction) => Promise<Result>
  ): Promise<Result>
  /** Like `act`, for the action that gives the target a group. */
  transfer<Result>(
    ref: MemberActionRef,
    work: (members: MembersInTransfer) => Promise<Result>
  ): Promise<Result>
}
