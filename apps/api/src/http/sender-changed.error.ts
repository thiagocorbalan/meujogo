import { DomainError } from "../kernel/domain-error.js"

export class SenderChangedError extends DomainError {
  readonly code = "sender_changed"
}
