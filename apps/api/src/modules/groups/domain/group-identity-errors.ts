import { DomainError } from "../../../kernel/domain-error.js"

export class SlugTakenError extends DomainError {
  readonly code = "slug_taken"
  override readonly field = "slug"
}

export class SlugLimitReachedError extends DomainError {
  readonly code = "slug_limit_reached"
  override readonly field = "slug"
}

export class LowContrastError extends DomainError {
  readonly code = "low_contrast"
  override readonly field = "accentColor"
  override readonly details: {
    readonly background: "light" | "dark"
    readonly suggestedColor: string
  }

  constructor(background: "light" | "dark", suggestedColor: string) {
    super()
    this.details = { background, suggestedColor }
  }
}

export class IdentityBusyError extends DomainError {
  readonly code = "identity_busy"
}
