import { isAPIError } from "better-auth/api"
import type { SessionReader } from "../application/ports/session-reader.js"
import type { AuthSession } from "../domain/auth-session.js"
import {
  isBanned,
  toAuthSession,
  type BetterAuthSession,
} from "./auth-session-mapper.js"

export interface SessionApi {
  getSession(input: {
    headers: Headers
    query?: { disableRefresh: boolean; disableCookieCache: boolean }
  }): Promise<BetterAuthSession | null>
}

/** A plain read extends the session, which would never end while something keeps reading it. */
export function withoutRenewal(api: SessionApi): SessionApi {
  return {
    getSession: ({ headers }) =>
      api.getSession({
        headers,
        query: { disableRefresh: true, disableCookieCache: true },
      }),
  }
}

export class BetterAuthSessionReader implements SessionReader {
  constructor(
    private readonly api: SessionApi,
    private readonly now = () => new Date()
  ) {}

  async read(headers: Headers): Promise<AuthSession | null> {
    const session = await this.findSession(headers)
    // The ban only stops new logins in Better Auth, not the ones already open.
    if (!session || isBanned(session.user, this.now())) return null
    return toAuthSession(session)
  }

  private async findSession(
    headers: Headers
  ): Promise<BetterAuthSession | null> {
    try {
      return await this.api.getSession({ headers })
    } catch (error) {
      // It throws, instead of `null`, when the session ends while it renews it.
      if (isAPIError(error) && error.status === "UNAUTHORIZED") return null
      throw error
    }
  }
}
