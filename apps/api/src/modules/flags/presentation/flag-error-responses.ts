import { HttpStatus } from "@nestjs/common"
import type { DomainErrorResponses } from "../../../http/domain-error-response.js"
import {
  FlagExistsError,
  FlagInUseError,
  FlagsBusyError,
} from "../domain/flag-errors.js"

export const FLAG_ERROR_RESPONSES: DomainErrorResponses = {
  [new FlagExistsError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Já existe uma flag com essa chave.",
  },
  [new FlagInUseError().code]: {
    status: HttpStatus.CONFLICT,
    message:
      "O código ainda usa esta flag. Ela só pode ser removida depois de sair dele.",
  },
  [new FlagsBusyError().code]: {
    status: HttpStatus.SERVICE_UNAVAILABLE,
    message: "Muita coisa mudando nas flags agora. Tenta de novo.",
  },
}
