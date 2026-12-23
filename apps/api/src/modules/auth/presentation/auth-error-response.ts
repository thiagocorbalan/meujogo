import type { ApiError } from "@meujogo/shared"

type FetchHandler = (request: Request) => Promise<Response>

const TOO_MANY_REQUESTS = 429
const API_CODE = /^[a-z]+(_[a-z]+)*$/

const RATE_LIMITED: ApiError = {
  code: "rate_limited",
  message: "Muitas tentativas seguidas. Espere um pouco e tente de novo.",
}

const BETTER_AUTH_ERRORS: Record<string, ApiError> = {
  INVALID_OTP: {
    code: "invalid_sign_in_code",
    message: "Código incorreto. Confira e tente de novo.",
  },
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
  if (code === null) return status === TOO_MANY_REQUESTS ? RATE_LIMITED : null
  if (API_CODE.test(code)) return null
  return (
    BETTER_AUTH_ERRORS[code] ?? {
      code: toSnakeCase(code),
      message: GENERIC_MESSAGE,
    }
  )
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
