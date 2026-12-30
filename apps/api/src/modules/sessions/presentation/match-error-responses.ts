import { HttpStatus } from "@nestjs/common"
import type { DomainErrorResponses } from "../../../http/domain-error-response.js"
import {
  EmptyTeamError,
  MatchInProgressError,
  MatchLimitReachedError,
  MatchNotRunningError,
  OnlyAdminBeforeTimeError,
  SameTeamError,
  TooManyPausesError,
} from "../domain/match-errors.js"

export const MATCH_ERROR_RESPONSES: DomainErrorResponses = {
  [new MatchInProgressError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Já tem uma partida rolando.",
  },
  [new MatchLimitReachedError().code]: {
    status: HttpStatus.CONFLICT,
    message: "As partidas de hoje acabaram. Falta encerrar a sessão.",
  },
  [new SameTeamError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Escolha dois times diferentes.",
  },
  [new EmptyTeamError("").code]: {
    status: HttpStatus.CONFLICT,
    message: (details) =>
      `O ${(details as EmptyTeamError["details"]).teamName} está sem jogadores.`,
  },
  [new MatchNotRunningError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Essa partida já acabou.",
  },
  [new TooManyPausesError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Essa partida já teve pausas demais.",
  },
  [new OnlyAdminBeforeTimeError().code]: {
    status: HttpStatus.FORBIDDEN,
    message: "Só o admin pode encerrar antes.",
  },
}
