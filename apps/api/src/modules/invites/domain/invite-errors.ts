import { DomainError } from "../../../kernel/domain-error.js"

export class InviteExpiredError extends DomainError {
  readonly code = "invite_expired"
}

export class GroupUnavailableError extends DomainError {
  readonly code = "group_unavailable"
}

export class PlayerAlreadyClaimedError extends DomainError {
  readonly code = "player_already_claimed"
}

export class RulesChangedError extends DomainError {
  readonly code = "rules_changed"
}

export class InviteBusyError extends DomainError {
  readonly code = "invite_busy"
}

export class RequestAlreadyAnsweredError extends DomainError {
  readonly code = "request_already_answered"
}
