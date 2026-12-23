import { HttpStatus } from "@nestjs/common"
import type { ApiError } from "@meujogo/shared"
import {
  InvalidEmailAddressError,
  SignInCodeRateLimitedError,
  UnauthenticatedError,
  type DomainError,
} from "../domain/auth-errors.js"

export interface DomainErrorResponse {
  status: HttpStatus
  body: ApiError
}

const RESPONSES: Record<string, { status: HttpStatus; message: string }> = {
  [new UnauthenticatedError().code]: {
    status: HttpStatus.UNAUTHORIZED,
    message: "Entre na sua conta para continuar.",
  },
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

const FALLBACK = {
  status: HttpStatus.BAD_REQUEST,
  message: "Não foi possível concluir o pedido.",
}

export function toDomainErrorResponse(error: DomainError): DomainErrorResponse {
  const { status, message } = RESPONSES[error.code] ?? FALLBACK
  return { status, body: { code: error.code, message } }
}
