import { DomainError } from "../../../kernel/domain-error.js"

export class InvalidDefaultVenueError extends DomainError {
  readonly code = "invalid_default_venue"
  override readonly details = {
    fields: { defaultVenueId: ["Escolha uma das quadras ativas do grupo."] },
  }
}

export class SettingsBusyError extends DomainError {
  readonly code = "settings_busy"
}
