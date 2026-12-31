import { HttpStatus } from "@nestjs/common"
import type { DomainErrorResponses } from "../../../http/domain-error-response.js"
import {
  AssistAlreadySetError,
  AssistNotAllowedError,
  EmptyTeamError,
  MatchInProgressError,
  MatchLimitReachedError,
  MatchNotRunningError,
  NotLastEventError,
  OnlyAdminBeforeLimitError,
  OnlyAdminBeforeTimeError,
  PlaceTakenError,
  PlayerNotAvailableError,
  PlayerNotOnFieldError,
  SameTeamError,
  SecondGoalkeeperError,
  SessionClosedError,
  StandingsChangedError,
  TooManyEventsError,
  TooManyPausesError,
  TooManyReopeningsError,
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
  [new TooManyReopeningsError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Essa partida já voltou vezes demais. Escolha quem fica.",
  },
  [new TooManyEventsError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Essa partida já teve lances demais.",
  },
  [new PlayerNotOnFieldError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Essa pessoa não estava em campo.",
  },
  [new PlayerNotAvailableError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Essa pessoa não pode entrar agora.",
  },
  [new SecondGoalkeeperError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Esse time já tem goleiro. Use Trocar goleiro.",
  },
  [new AssistNotAllowedError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Esse lance não tem assistência.",
  },
  [new AssistAlreadySetError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Esse gol já tem assistência. Só o admin muda.",
  },
  [new NotLastEventError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Esse não é mais o seu último lance.",
  },
  [new PlaceTakenError().code]: {
    status: HttpStatus.CONFLICT,
    message: "A vaga já foi ocupada.",
  },
  [new SessionClosedError().code]: {
    status: HttpStatus.CONFLICT,
    message: "A sessão já foi encerrada.",
  },
  [new OnlyAdminBeforeTimeError().code]: {
    status: HttpStatus.FORBIDDEN,
    message: "Só o admin pode encerrar antes.",
  },
  [new OnlyAdminBeforeLimitError().code]: {
    status: HttpStatus.FORBIDDEN,
    message: "Só o admin encerra antes da última partida.",
  },
  [new StandingsChangedError().code]: {
    status: HttpStatus.CONFLICT,
    message: "A classificação mudou. Confira e confirme de novo.",
  },
}
