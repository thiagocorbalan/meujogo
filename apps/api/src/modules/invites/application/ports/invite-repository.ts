import type { GroupRole } from "../../../../kernel/group-role.js"
import type { ClaimablePlayer } from "../../domain/claimable-player.js"
import type { InviteAuditEntry } from "../../domain/invite-audit.js"
import type { FoundInvite, Invite } from "../../domain/invite.js"
import type { Participation } from "../../domain/participation.js"

export const INVITE_REPOSITORY = Symbol("InviteRepository")

/** Someone acting on the invite or on the requests of their group. */
export interface ActorRef {
  readonly groupId: string
  readonly memberId: string
  readonly userId: string
}

export interface PersonInGroup {
  readonly groupId: string
  readonly userId: string
}

export interface RulesToAccept {
  readonly contentMd: string
  readonly version: number
}

/** The invite of one group, while the role of who acts cannot change. */
export interface InviteInReplacement {
  /** `null` when the actor is no longer in the group. */
  readonly actorRole: GroupRole | null
  /** The previous link stops working. */
  save(invite: Invite): Promise<void>
  /** Signed by the actor. */
  record(entry: InviteAuditEntry): Promise<void>
}

export interface InviteRepository {
  /** Expired or not. */
  findOf(groupId: string): Promise<Invite | null>
  /** Expired or not. */
  findByToken(token: string): Promise<FoundInvite | null>
  findParticipation(person: PersonInGroup): Promise<Participation | null>
  /** Without an account, not removed and not requested by anyone, in no particular order. */
  listClaimablePlayers(groupId: string): Promise<ClaimablePlayer[]>
  /** `null` when the group has no rules, never written or cleared. */
  findRules(groupId: string): Promise<RulesToAccept | null>
  /**
   * Waits for whoever is joining by the current link; saved whole or not at all.
   * Throws `InviteBusyError` when the turn takes too long to come.
   */
  replace<Result>(
    actor: ActorRef,
    work: (invite: InviteInReplacement) => Promise<Result>
  ): Promise<Result>
}
