import { HttpStatus } from "@nestjs/common"
import type { DomainErrorResponses } from "../../../http/domain-error-response.js"
import {
  EnteringPlayersChangedError,
  MatchCannotReopenError,
  MatchEndChangedError,
  NotAwaitingTiebreakError,
  QueueTeamChangedError,
  QueueTeamMissingError,
  QueueTooShortError,
  RotationAlreadyAppliedError,
  RotationPendingError,
  TeamAlreadyFormedError,
  TeamLimitReachedError,
  WrongLeavingCountError,
} from "../domain/rotation-errors.js"

export const ROTATION_ERROR_RESPONSES: DomainErrorResponses = {
  [new NotAwaitingTiebreakError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Essa partida não está esperando desempate.",
  },
  [new MatchEndChangedError().code]: {
    status: HttpStatus.CONFLICT,
    message: "A partida foi encerrada de novo. Confira antes de continuar.",
  },
  [new MatchCannotReopenError().code]: {
    status: HttpStatus.CONFLICT,
    message:
      "Essa partida já tinha sido encerrada e não volta. Escolha quem fica.",
  },
  [new RotationPendingError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Falta escolher quem sai.",
  },
  [new RotationAlreadyAppliedError().code]: {
    status: HttpStatus.CONFLICT,
    message: "O rodízio dessa partida já foi feito.",
  },
  [new QueueTeamMissingError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Escolha primeiro em qual time a fila entra.",
  },
  [new QueueTeamChangedError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Outra pessoa já escolheu o time que recebe a fila.",
  },
  [new EnteringPlayersChangedError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Quem entra mudou. Confira de novo.",
  },
  [new WrongLeavingCountError(0).code]: {
    status: HttpStatus.CONFLICT,
    message: (details) =>
      `Escolha ${String((details as WrongLeavingCountError["details"]).leavingCount)} para sair.`,
  },
  [new QueueTooShortError().code]: {
    status: HttpStatus.CONFLICT,
    message: "A fila ainda não completa um time.",
  },
  [new TeamLimitReachedError().code]: {
    status: HttpStatus.CONFLICT,
    message: "O jogo já está com o máximo de times.",
  },
  [new TeamAlreadyFormedError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Outra pessoa já formou esse time.",
  },
}
