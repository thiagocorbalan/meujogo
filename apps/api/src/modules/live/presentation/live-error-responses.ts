import { HttpStatus } from "@nestjs/common"
import type { DomainErrorResponses } from "../../../http/domain-error-response.js"
import { LiveUpdatesUnavailableError } from "../domain/live-errors.js"

export const LIVE_ERROR_RESPONSES: DomainErrorResponses = {
  [new LiveUpdatesUnavailableError().code]: {
    status: HttpStatus.SERVICE_UNAVAILABLE,
    message: "O jogo ao vivo saiu do ar por um instante. Tenta de novo.",
  },
}
