import type { SessionReader } from "../application/ports/session-reader.js"
import type { FetchHandler } from "./auth-error-response.js"

const AUTH_BASE_PATH = "/api/auth"

/**
 * Better Auth answers 403, 415 and 429 before its own hooks run, and each one
 * would tell that the route exists.
 */
export function concealTwoFactorRoutes(
  handler: FetchHandler,
  sessions: SessionReader
): FetchHandler {
  return async (request) => {
    if (!isTwoFactorRoute(request)) return handler(request)
    const session = await sessions.read(request.headers)
    const isSuperadmin = session?.user.platformRole === "superadmin"
    return handler(isSuperadmin ? request : asUnknownRoute(request))
  }
}

function isTwoFactorRoute(request: Request): boolean {
  return new URL(request.url).pathname.startsWith(
    `${AUTH_BASE_PATH}/two-factor/`
  )
}

function asUnknownRoute({ url, method, headers }: Request): Request {
  return new Request(new URL(`${AUTH_BASE_PATH}/unknown-route`, url), {
    method,
    headers,
  })
}
