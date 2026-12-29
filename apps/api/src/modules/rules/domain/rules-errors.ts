import { DomainError } from "../../../kernel/domain-error.js"

export class RulesBusyError extends DomainError {
  readonly code = "rules_busy"
}
