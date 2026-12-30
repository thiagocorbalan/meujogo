import { HttpStatus } from "@nestjs/common"
import type { DomainErrorResponses } from "../../../http/domain-error-response.js"
import {
  InvalidTransitionError,
  SessionAlreadyExistsError,
  SessionAlreadyStartedError,
  SessionBusyError,
  SessionInProgressError,
  SessionSameDayError,
} from "../domain/session-errors.js"

export const SESSION_ERROR_RESPONSES: DomainErrorResponses = {
  [new SessionSameDayError(new Date(0)).code]: {
    status: HttpStatus.CONFLICT,
    message: "Já existe um jogo neste dia.",
  },
  [new SessionAlreadyExistsError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Já tem um jogo marcado neste dia e hora.",
  },
  [new SessionInProgressError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Tem um jogo rolando agora.",
  },
  [new SessionAlreadyStartedError().code]: {
    status: HttpStatus.CONFLICT,
    message: "O jogo já começou.",
  },
  [new InvalidTransitionError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Isso não dá mais para fazer neste jogo.",
  },
  [new SessionBusyError().code]: {
    status: HttpStatus.SERVICE_UNAVAILABLE,
    message: "Muita gente mexendo neste jogo agora. Tenta de novo.",
  },
}
