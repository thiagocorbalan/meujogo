import { HttpStatus } from "@nestjs/common"
import type { DomainErrorResponses } from "../../../http/domain-error-response.js"
import {
  GroupUnavailableError,
  InviteBusyError,
  InviteExpiredError,
  PlayerAlreadyClaimedError,
  RequestAlreadyAnsweredError,
  RulesChangedError,
} from "../domain/invite-errors.js"

export const INVITE_ERROR_RESPONSES: DomainErrorResponses = {
  [new InviteExpiredError().code]: {
    status: HttpStatus.GONE,
    message: "Convite expirado, peça um novo ao organizador",
  },
  [new GroupUnavailableError().code]: {
    status: HttpStatus.GONE,
    message: "Este grupo está indisponível.",
  },
  [new PlayerAlreadyClaimedError().code]: {
    status: HttpStatus.CONFLICT,
    message:
      "Alguém acabou de escolher esse nome. Escolhe outro ou fala com o organizador.",
  },
  [new RulesChangedError().code]: {
    status: HttpStatus.CONFLICT,
    message: "As regras do grupo mudaram. Lê de novo antes de entrar.",
  },
  [new RequestAlreadyAnsweredError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Esse pedido já foi respondido.",
  },
  [new InviteBusyError().code]: {
    status: HttpStatus.SERVICE_UNAVAILABLE,
    message: "Muita gente entrando agora. Tenta de novo.",
  },
}
