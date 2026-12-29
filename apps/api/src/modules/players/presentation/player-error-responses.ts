import { HttpStatus } from "@nestjs/common"
import type { DomainErrorResponses } from "../../../http/domain-error-response.js"
import {
  PlayerHasHistoryError,
  PlayerRemovedError,
  PlayerRequestedError,
} from "../domain/player-errors.js"

export const PLAYER_ERROR_RESPONSES: DomainErrorResponses = {
  [new PlayerHasHistoryError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Este jogador tem jogos no histórico. Dá para inativar.",
  },
  [new PlayerRemovedError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Não dá mais para alterar este jogador: a conta foi excluída.",
  },
  [new PlayerRequestedError().code]: {
    status: HttpStatus.CONFLICT,
    message:
      "Alguém pediu para entrar como este jogador. Responda ao pedido antes de excluir.",
  },
}
