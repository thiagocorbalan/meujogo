import { HttpStatus } from "@nestjs/common"
import type { DomainErrorResponses } from "../../../http/domain-error-response.js"
import {
  SeasonAlreadyClosedError,
  SeasonWithoutSessionsError,
  SeasonsBusyError,
  SessionInProgressError,
} from "../domain/season-errors.js"

export const SEASON_ERROR_RESPONSES: DomainErrorResponses = {
  [new SeasonAlreadyClosedError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Esta temporada já foi encerrada.",
  },
  [new SessionInProgressError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Tem um jogo rolando agora.",
  },
  [new SeasonWithoutSessionsError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Esta temporada ainda não tem jogo encerrado.",
  },
  [new SeasonsBusyError().code]: {
    status: HttpStatus.SERVICE_UNAVAILABLE,
    message: "Muita coisa mudando na temporada agora. Tenta de novo.",
  },
}
