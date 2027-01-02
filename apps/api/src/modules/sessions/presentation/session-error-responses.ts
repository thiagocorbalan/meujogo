import { HttpStatus } from "@nestjs/common"
import type { DomainErrorResponses } from "../../../http/domain-error-response.js"
import { dayAndHourOf } from "../domain/game-day.js"
import {
  AnswerDeadlinePassedError,
  AttendanceChangedError,
  GoalkeeperLimitInGameError,
  GoalkeeperLimitReachedError,
  GoalkeepersLockedError,
  InvalidTransitionError,
  NoOpenSpotError,
  NotEnoughPlayersError,
  SessionAlreadyExistsError,
  SessionAlreadyStartedError,
  SessionBusyError,
  SessionInProgressError,
  SessionNotClosedError,
  SessionSameDayError,
  SingleMatchNeedsTwoTeamsError,
  TeamsLockedError,
  TooManyPlayersError,
  VestAlreadyTakenError,
} from "../domain/session-errors.js"

import { MATCH_ERROR_RESPONSES } from "./match-error-responses.js"
import { ROTATION_ERROR_RESPONSES } from "./rotation-error-responses.js"

export const SESSION_ERROR_RESPONSES: DomainErrorResponses = {
  ...MATCH_ERROR_RESPONSES,
  ...ROTATION_ERROR_RESPONSES,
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
  [new GoalkeeperLimitReachedError(0).code]: {
    status: HttpStatus.CONFLICT,
    message: (details) =>
      `Máximo de ${String((details as GoalkeeperLimitReachedError["details"]).limit)} goleiros.`,
  },
  [new GoalkeeperLimitInGameError(0, new Date(0)).code]: {
    status: HttpStatus.CONFLICT,
    message: (details) =>
      describeFullGoal(details as GoalkeeperLimitInGameError["details"]),
  },
  [new AnswerDeadlinePassedError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Falta pouco para o jogo. Fale com quem organiza.",
  },
  [new NoOpenSpotError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Esse time já está completo.",
  },
  [new NotEnoughPlayersError(0).code]: {
    status: HttpStatus.CONFLICT,
    message: (details) =>
      describeMissing(
        (details as NotEnoughPlayersError["details"]).missingPlayers
      ),
  },
  [new TooManyPlayersError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Tem gente demais para um sorteio só.",
  },
  [new TeamsLockedError().code]: {
    status: HttpStatus.CONFLICT,
    message: "A 1ª partida já começou. Os times estão definidos.",
  },
  [new AttendanceChangedError().code]: {
    status: HttpStatus.CONFLICT,
    message: "A presença ou os times mudaram. Sorteia de novo.",
  },
  [new VestAlreadyTakenError("").code]: {
    status: HttpStatus.CONFLICT,
    message: (details) =>
      `Essa cor já é do ${(details as VestAlreadyTakenError["details"]).teamName}.`,
  },
  [new GoalkeepersLockedError().code]: {
    status: HttpStatus.CONFLICT,
    message: "A 1ª partida já começou. O preparo está definido.",
  },
  [new SingleMatchNeedsTwoTeamsError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Só dá para jogar uma partida só com 2 times.",
  },
  [new SessionNotClosedError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Esta sessão ainda não foi encerrada.",
  },
}

function describeFullGoal({
  limit,
  startsAt,
}: GoalkeeperLimitInGameError["details"]): string {
  const game = dayAndHourOf(new Date(startsAt))
  return `O jogo de ${game} já tem o máximo de ${String(limit)} goleiros.`
}

function describeMissing(missingPlayers: number): string {
  return missingPlayers === 1
    ? "Falta 1 jogador."
    : `Faltam ${String(missingPlayers)} jogadores.`
}
