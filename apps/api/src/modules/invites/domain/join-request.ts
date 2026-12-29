import { NotFoundError } from "../../../kernel/domain-error.js"
import type { ClaimablePlayer, Newcomer } from "./claimable-player.js"
import { RequestAlreadyAnsweredError } from "./invite-errors.js"
import type { InvitedGroup } from "./invited-group.js"
import type { RequestedChoice } from "./join-choice.js"
import type { MemberStatus } from "./participation.js"

/** A request as the admins read it. */
export interface JoinRequest {
  readonly id: string
  /** `null` when the account has no name to show. */
  readonly accountName: string | null
  readonly choice:
    | { readonly kind: "existing"; readonly player: ClaimablePlayer }
    | ({ readonly kind: "new" } & Newcomer)
  readonly requestedAt: Date
}

/** A request as the person who made it reads it. */
export interface MyJoinRequest {
  readonly status: "pending" | "declined"
  readonly group: InvitedGroup
}

/** The row behind a request, answered or not. */
export interface StoredRequest {
  readonly id: string
  readonly userId: string
  readonly status: MemberStatus
  /** `null` once answered. */
  readonly choice: RequestedChoice | null
}

export interface PendingRequest extends StoredRequest {
  readonly choice: RequestedChoice
}

export function requirePending(request: StoredRequest | null): PendingRequest {
  if (!request) throw new NotFoundError()
  const { status, choice } = request
  if (status !== "pending" || !choice) throw new RequestAlreadyAnsweredError()
  return { ...request, choice }
}
