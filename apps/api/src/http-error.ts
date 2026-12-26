import { HttpStatus } from "@nestjs/common"
import type { ApiError } from "@meujogo/shared"

export interface JsonResponse {
  status(code: number): { json(body: unknown): void }
}

const BY_STATUS: Partial<Record<HttpStatus, ApiError>> = {
  [HttpStatus.BAD_REQUEST]: {
    code: "bad_request",
    message: "O pedido veio com dados inválidos.",
  },
  [HttpStatus.UNAUTHORIZED]: {
    code: "unauthenticated",
    message: "Entre na sua conta para continuar.",
  },
  [HttpStatus.FORBIDDEN]: {
    code: "forbidden",
    message: "Você não tem permissão para isso.",
  },
  [HttpStatus.NOT_FOUND]: {
    code: "not_found",
    message: "Não encontramos o que você procurou.",
  },
  [HttpStatus.METHOD_NOT_ALLOWED]: {
    code: "method_not_allowed",
    message: "Esta ação não é aceita aqui.",
  },
  [HttpStatus.CONFLICT]: {
    code: "conflict",
    message: "Isso conflita com o que já existe.",
  },
  [HttpStatus.PAYLOAD_TOO_LARGE]: {
    code: "payload_too_large",
    message: "O pedido é grande demais.",
  },
  [HttpStatus.UNSUPPORTED_MEDIA_TYPE]: {
    code: "unsupported_media_type",
    message: "Formato de pedido não aceito.",
  },
  [HttpStatus.UNPROCESSABLE_ENTITY]: {
    code: "unprocessable_entity",
    message: "Não foi possível processar estes dados.",
  },
  [HttpStatus.TOO_MANY_REQUESTS]: {
    code: "rate_limited",
    message: "Muitas tentativas seguidas. Espere um pouco e tente de novo.",
  },
}

export const INTERNAL_ERROR: ApiError = {
  code: "internal_error",
  message: "Algo deu errado do nosso lado. Tente de novo em instantes.",
}

const REQUEST_FAILED: ApiError = {
  code: "request_failed",
  message: "Não foi possível concluir o pedido.",
}

export function apiErrorForStatus(status: number): ApiError {
  const known = BY_STATUS[status as HttpStatus]
  if (known) return known
  return status >= 500 ? INTERNAL_ERROR : REQUEST_FAILED
}
