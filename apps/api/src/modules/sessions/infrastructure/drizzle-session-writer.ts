import { and, asc, eq, or, type SQL } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import { gameSession } from "../../../db/schema/index.js"
import type { SessionCanceler } from "../application/ports/session-canceler.js"
import type {
  OpenSessionsLock,
  SessionLock,
} from "../application/ports/session-lock.js"
import type { SessionRef } from "../application/session-ref.js"
import type { Session } from "../domain/session.js"
import {
  isNotStarted,
  isOfGroup,
  isOpen,
  isSession,
  selectSessions,
} from "./session-rows.js"

export class DrizzleSessionWriter
  implements SessionLock, OpenSessionsLock, SessionCanceler
{
  constructor(private readonly db: Database) {}

  async lock(ref: SessionRef): Promise<Session | null> {
    const [locked] = await selectSessions(this.db)
      .where(isSession(ref))
      .for("no key update", { of: gameSession })
    return locked ?? null
  }

  lockNotStarted(groupId: string): Promise<Session[]> {
    return this.lockInOrder(and(isOfGroup(groupId), isNotStarted()))
  }

  lockOpen(groupId: string): Promise<Session[]> {
    return this.lockInOrder(and(isOfGroup(groupId), isOpen()))
  }

  lockWithNotStarted({ groupId, sessionId }: SessionRef): Promise<Session[]> {
    return this.lockInOrder(
      and(isOfGroup(groupId), or(eq(gameSession.id, sessionId), isNotStarted()))
    )
  }

  async cancel(ref: SessionRef, canceledAt: Date): Promise<void> {
    await this.db
      .update(gameSession)
      .set({ status: "canceled", canceledAt })
      .where(isSession(ref))
  }

  private async lockInOrder(condition: SQL | undefined): Promise<Session[]> {
    return selectSessions(this.db)
      .where(condition)
      .orderBy(asc(gameSession.id))
      .for("no key update", { of: gameSession })
  }
}
