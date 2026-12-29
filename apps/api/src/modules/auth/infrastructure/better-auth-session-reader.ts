import { isAPIError } from "better-auth/api"
import type { SessionReader } from "../application/ports/session-reader.js"
import type { AuthSession } from "../domain/auth-session.js"
import { toAuthSession, type BetterAuthSession } from "./auth-session-mapper.js"

export interface SessionApi {
  getSession(input: { headers: Headers }): Promise<BetterAuthSession | null>
}

export class BetterAuthSessionReader implements SessionReader {
  constructor(private readonly api: SessionApi) {}

  async read(headers: Headers): Promise<AuthSession | null> {
    const session = await this.findSession(headers)
    return session ? toAuthSession(session) : null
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
