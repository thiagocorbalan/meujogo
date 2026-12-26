import { HttpStatus } from "@nestjs/common"
import type { DomainErrorResponses } from "../../../http/domain-error-response.js"
import {
  InvalidEmailAddressError,
  SignInCodeRateLimitedError,
} from "../domain/auth-errors.js"

export const SIGN_IN_ERROR_RESPONSES: DomainErrorResponses = {
  [new SignInCodeRateLimitedError().code]: {
    status: HttpStatus.TOO_MANY_REQUESTS,
    message:
      "Você pediu códigos demais. Espere alguns minutos e tente de novo.",
  },
  [new InvalidEmailAddressError().code]: {
    status: HttpStatus.BAD_REQUEST,
    message: "Informe um e-mail válido.",
  },
}
