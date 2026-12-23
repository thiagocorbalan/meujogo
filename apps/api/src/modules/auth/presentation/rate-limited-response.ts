import type { ApiError } from "@meujogo/shared"

type FetchHandler = (request: Request) => Promise<Response>

const TOO_MANY_REQUESTS = 429

const RATE_LIMITED: ApiError = {
  code: "rate_limited",
  message: "Muitas tentativas seguidas. Espere um pouco e tente de novo.",
}

export function withRateLimitedBody(handler: FetchHandler): FetchHandler {
  return async (request) => {
    const response = await handler(request)
    if (response.status !== TOO_MANY_REQUESTS) return response
    const body: unknown = await response
      .clone()
      .json()
      .catch(() => null)
    if (hasCode(body)) return response
    return rateLimitedResponse(response.headers)
  }
}

function hasCode(body: unknown): boolean {
  return typeof body === "object" && body !== null && "code" in body
}

function rateLimitedResponse(original: Headers): Response {
  const headers = new Headers(original)
  headers.delete("Content-Length")
  headers.set("Content-Type", "application/json")
  return new Response(JSON.stringify(RATE_LIMITED), {
    status: TOO_MANY_REQUESTS,
    headers,
  })
}
