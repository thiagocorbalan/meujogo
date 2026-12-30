import type { Database } from "../../../db/database.js"
import { gameSession } from "../../../db/schema/index.js"
import type { SessionCanceler } from "../application/ports/session-canceler.js"
import type { SessionRef } from "../application/ports/session-finder.js"
import type { SessionLock } from "../application/ports/session-lock.js"
import type { Session } from "../domain/session.js"
import { isSession, selectSessions } from "./session-rows.js"

export class DrizzleSessionWriter implements SessionLock, SessionCanceler {
  constructor(private readonly db: Database) {}

  async lock(ref: SessionRef): Promise<Session | null> {
    const [locked] = await selectSessions(this.db)
      .where(isSession(ref))
      .for("update", { of: gameSession })
    return locked ?? null
  }

  async cancel(ref: SessionRef, canceledAt: Date): Promise<void> {
    await this.db
      .update(gameSession)
      .set({ status: "canceled", canceledAt })
      .where(isSession(ref))
  }
}
