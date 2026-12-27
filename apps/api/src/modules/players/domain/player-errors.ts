import { DomainError } from "../../../kernel/domain-error.js"

export class PlayerHasHistoryError extends DomainError {
  readonly code = "player_has_history"
}

export class PlayerRemovedError extends DomainError {
  readonly code = "player_removed"
}

export class PlayerRequestedError extends DomainError {
  readonly code = "player_requested"
}
