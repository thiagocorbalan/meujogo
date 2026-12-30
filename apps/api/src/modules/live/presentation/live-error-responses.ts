import { HttpStatus } from "@nestjs/common"
import type { DomainErrorResponses } from "../../../http/domain-error-response.js"
import {
  LiveUpdatesUnavailableError,
  TooManyLiveConnectionsError,
} from "../domain/live-errors.js"

export const LIVE_ERROR_RESPONSES: DomainErrorResponses = {
  [new TooManyLiveConnectionsError().code]: {
    status: HttpStatus.TOO_MANY_REQUESTS,
    message: "Você está com muitas telas de jogo abertas. Feche alguma delas.",
  },
  [new LiveUpdatesUnavailableError().code]: {
    status: HttpStatus.SERVICE_UNAVAILABLE,
    message: "O jogo ao vivo saiu do ar por um instante. Tenta de novo.",
  },
}
