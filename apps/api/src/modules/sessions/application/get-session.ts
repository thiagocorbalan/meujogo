import { NotFoundError } from "../../../kernel/domain-error.js"
import type { Session } from "../domain/session.js"
import type { SessionFinder } from "./ports/session-finder.js"
import type { SessionRef } from "./session-ref.js"

export class GetSession {
  constructor(private readonly sessions: SessionFinder) {}

  async execute(ref: SessionRef): Promise<Session> {
    const session = await this.sessions.find(ref)
    if (!session) throw new NotFoundError()
    return session
  }
}
