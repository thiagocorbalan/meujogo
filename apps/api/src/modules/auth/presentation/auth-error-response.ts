import type { ApiError } from "@meujogo/shared"
import { apiErrorForStatus } from "../../../http-error.js"
import { UnauthenticatedError } from "../../../kernel/domain-error.js"
import { toDomainErrorResponse } from "../../../http/domain-error-response.js"
import { InvalidTotpCodeError } from "../domain/auth-errors.js"
import { SIGN_IN_ERROR_RESPONSES } from "./sign-in-error-responses.js"

export type FetchHandler = (request: Request) => Promise<Response>

const API_CODE = /^[a-z]+(_[a-z]+)*$/

const BETTER_AUTH_ERRORS: Record<string, ApiError> = {
  UNAUTHORIZED: toDomainErrorResponse(new UnauthenticatedError()).body,
  INVALID_OTP: {
    code: "invalid_sign_in_code",
    message: "Código incorreto. Confira e tente de novo.",
  },
  INVALID_CODE: toDomainErrorResponse(
    new InvalidTotpCodeError(),
    SIGN_IN_ERROR_RESPONSES
  ).body,
  OTP_EXPIRED: {
    code: "sign_in_code_expired",
    message: "Este código venceu. Peça um novo.",
  },
  TOO_MANY_ATTEMPTS: {
    code: "too_many_sign_in_attempts",
    message: "Tentativas demais com este código. Peça um novo.",
  },
}

const GENERIC_MESSAGE = "Não foi possível concluir o pedido."

export function withApiErrorBody(handler: FetchHandler): FetchHandler {
  return async (request) => {
    const response = await handler(request)
    if (response.status < 400) return response
    const translated = translate(response.status, await jsonBody(response))
    return translated ? withBody(response, translated) : response
  }
}

function translate(status: number, body: unknown): ApiError | null {
  const code = codeOf(body)
  if (code === null) return apiErrorForStatus(status)
  const known = BETTER_AUTH_ERRORS[code.toUpperCase()]
  if (known) return known
  if (API_CODE.test(code)) return null
  return {
    code: toSnakeCase(code),
    message: GENERIC_MESSAGE,
  }
}

function codeOf(body: unknown): string | null {
  if (typeof body !== "object" || body === null || !("code" in body)) {
    return null
  }
  return typeof body.code === "string" ? body.code : null
}

async function jsonBody(response: Response): Promise<unknown> {
  return response
    .clone()
    .json()
    .catch(() => null)
}

function withBody(original: Response, body: ApiError): Response {
  const headers = new Headers(original.headers)
  headers.delete("Content-Length")
  headers.set("Content-Type", "application/json")
  return new Response(JSON.stringify(body), {
    status: original.status,
    headers,
  })
}

function toSnakeCase(code: string): string {
  return code
    .toLowerCase()
    .replace(/[^a-z]+/g, "_")
    .replace(/^_+|_+$/g, "")
}
