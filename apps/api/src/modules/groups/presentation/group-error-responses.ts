import { HttpStatus } from "@nestjs/common"
import type { DomainErrorResponses } from "../../../http/domain-error-response.js"
import { AccountNameRequiredError } from "../domain/create-group-errors.js"
import {
  InvalidDefaultVenueError,
  SettingsBusyError,
} from "../domain/group-settings-errors.js"

export const GROUP_ERROR_RESPONSES: DomainErrorResponses = {
  [new AccountNameRequiredError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Antes de criar o grupo, diga como te chamam.",
  },
  [new InvalidDefaultVenueError().code]: {
    status: HttpStatus.BAD_REQUEST,
    message: "Confira a quadra padrão e tente de novo.",
  },
  [new SettingsBusyError().code]: {
    status: HttpStatus.SERVICE_UNAVAILABLE,
    message: "Muita coisa mudando na configuração agora. Tenta de novo.",
  },
}
