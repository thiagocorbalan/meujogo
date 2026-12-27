import { DomainError } from "../../../kernel/domain-error.js"

export class FlagExistsError extends DomainError {
  readonly code = "flag_exists"
  override readonly field = "key"
}

export class FlagInUseError extends DomainError {
  readonly code = "flag_in_use"
}
