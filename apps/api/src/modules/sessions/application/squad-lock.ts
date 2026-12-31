import type { MatchEvent } from "@meujogo/engines"
import { NotFoundError } from "../../../kernel/domain-error.js"
import { hasNotStarted } from "../domain/session-status.js"
import type { Session } from "../domain/session.js"
import type { OpenSessionsLock, SessionLock } from "./ports/session-lock.js"
import type { SessionRef } from "./session-ref.js"

export interface SessionWithGames {
  readonly session: Session
  /** The other games of the group that an injury reaches, and none for the rest. */
  readonly notStarted: readonly Session[]
}

/** The sessions that a change of who plays may write. Only an injury reaches the other games. */
export class SquadLock {
  constructor(
    private readonly sessions: SessionLock,
    private readonly openSessions: OpenSessionsLock
  ) {}

  async lock(ref: SessionRef): Promise<SessionWithGames> {
    const session = await this.sessions.lock(ref)
    if (!session) throw new NotFoundError()
    return { session, notStarted: [] }
  }

  lockFor(
    change: MatchEvent["type"] | "permanent" | undefined,
    ref: SessionRef
  ): Promise<SessionWithGames> {
    return change === "injury" ? this.lockWithGames(ref) : this.lock(ref)
  }

  private async lockWithGames(ref: SessionRef): Promise<SessionWithGames> {
    const locked = await this.openSessions.lockWithNotStarted(ref)
    const session = locked.find(({ id }) => id === ref.sessionId)
    if (!session) throw new NotFoundError()
    return {
      session,
      notStarted: locked.filter(
        ({ id, status }) => id !== ref.sessionId && hasNotStarted(status)
      ),
    }
  }
}
