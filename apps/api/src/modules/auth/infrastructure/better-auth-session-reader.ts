import type { SessionReader } from "../application/ports/session-reader.js"
import type { AuthSession } from "../domain/auth-session.js"
import { toAuthSession, type BetterAuthSession } from "./auth-session-mapper.js"

export interface SessionApi {
  getSession(input: { headers: Headers }): Promise<BetterAuthSession | null>
}

export class BetterAuthSessionReader implements SessionReader {
  constructor(private readonly api: SessionApi) {}

  async read(headers: Headers): Promise<AuthSession | null> {
    const session = await this.api.getSession({ headers })
    return session ? toAuthSession(session) : null
  }
}
