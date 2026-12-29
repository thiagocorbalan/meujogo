import { HttpStatus } from "@nestjs/common"
import type { DomainErrorResponses } from "../../../http/domain-error-response.js"
import { RulesBusyError } from "../domain/rules-errors.js"

export const RULES_ERROR_RESPONSES: DomainErrorResponses = {
  [new RulesBusyError().code]: {
    status: HttpStatus.SERVICE_UNAVAILABLE,
    message: "Muita coisa mudando nas regras agora. Tenta de novo.",
  },
}
