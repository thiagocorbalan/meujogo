import { DomainError } from "../kernel/domain-error.js"

export type FieldErrors = Readonly<Record<string, readonly string[]>>

export class ValidationFailedError extends DomainError {
  readonly code = "validation_failed"
  override readonly details: { readonly fields: FieldErrors }

  constructor(fields: FieldErrors) {
    super()
    this.details = { fields }
  }
}
