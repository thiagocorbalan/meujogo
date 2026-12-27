import { UnauthenticatedError } from "../../../kernel/domain-error.js"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import type { SessionReader } from "./ports/session-reader.js"

export class GetCurrentUser {
  constructor(private readonly sessions: SessionReader) {}

  async execute(headers: Headers): Promise<AuthenticatedUser> {
    const session = await this.sessions.read(headers)
    if (!session) throw new UnauthenticatedError()
    return session.user
  }
}
