import type { GroupRole } from "../../../../kernel/group-role.js"
import type { NewcomerPlayer } from "../../domain/claimable-player.js"
import type { InviteAuditEntry } from "../../domain/invite-audit.js"
import type {
  JoinRequest,
  MyJoinRequest,
  StoredRequest,
} from "../../domain/join-request.js"
import type { ActorRef } from "./invite-repository.js"
import type { AnsweredPerson } from "./join-answer-notice.js"

export const JOIN_REQUEST_REPOSITORY = Symbol("JoinRequestRepository")

export interface AnswerRef extends ActorRef {
  readonly requestId: string
}

/** With the name exactly as the account wrote it. */
export type JoinRequestRecord = Omit<JoinRequest, "accountName"> & {
  readonly accountName: string
}

/** A request being answered, while nobody else can answer it or change the role of who does. */
export interface AnswerInProgress {
  /** `null` when the actor is no longer in the group. */
  readonly actorRole: GroupRole | null
  /** `null` when the group has no such request. */
  readonly request: StoredRequest | null
  findInitialElo(): Promise<number>
  /** `false` when the player already has an account. */
  linkPlayer(playerId: string, userId: string): Promise<boolean>
  /** Already linked to the account. */
  createPlayer(userId: string, player: NewcomerPlayer): Promise<string>
  /** Lets go of the requested player. */
  close(requestId: string, status: "active" | "declined"): Promise<void>
  findPerson(userId: string): Promise<AnsweredPerson>
  /** Signed by the actor. */
  record(entry: InviteAuditEntry): Promise<void>
}

export interface JoinRequestRepository {
  /** Pending and declined, also of groups that are not available. */
  listOf(userId: string): Promise<MyJoinRequest[]>
  /** From the oldest to the newest. */
  listPending(groupId: string): Promise<JoinRequestRecord[]>
  /**
   * Saved whole or not at all.
   * Throws `InviteBusyError` when the turn takes too long to come.
   */
  answer<Result>(
    ref: AnswerRef,
    work: (answer: AnswerInProgress) => Promise<Result>
  ): Promise<Result>
}
