import { and, desc, eq, inArray, type SQL } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import { gameSession } from "../../../db/schema/index.js"
import type { CurrentSessionReader } from "../application/ports/current-session-reader.js"
import type { SessionFinder } from "../application/ports/session-finder.js"
import type { SessionRef } from "../application/session-ref.js"
import {
  OPEN_STATUSES,
  VALID_STATUSES,
  type SessionStatus,
} from "../domain/session-status.js"
import type { Session, SessionConfig } from "../domain/session.js"
import { isSession, selectGroupConfig, selectSessions } from "./session-rows.js"

export class DrizzleSessionReader
  implements SessionFinder, CurrentSessionReader
{
  constructor(private readonly db: Database) {}

  async find(ref: SessionRef): Promise<Session | null> {
    const [found] = await selectSessions(this.db).where(isSession(ref))
    return found ?? null
  }

  listOpen(groupId: string): Promise<Session[]> {
    return selectSessions(this.db)
      .where(isIn(groupId, OPEN_STATUSES))
      .orderBy(desc(gameSession.startsAt))
  }

  async findLatestStart(groupId: string): Promise<Date | null> {
    const [latest] = await this.db
      .select({ startsAt: gameSession.startsAt })
      .from(gameSession)
      .where(isIn(groupId, VALID_STATUSES))
      .orderBy(desc(gameSession.startsAt))
      .limit(1)
    return latest?.startsAt ?? null
  }

  async readConfig(groupId: string): Promise<SessionConfig> {
    const [config] = await selectGroupConfig(this.db, groupId)
    if (!config) throw new Error("Group without settings")
    return config
  }
}

function isIn(
  groupId: string,
  statuses: readonly SessionStatus[]
): SQL | undefined {
  return and(
    eq(gameSession.groupId, groupId),
    inArray(gameSession.status, [...statuses])
  )
}
