import { and, asc, desc, eq, gt, inArray, lte, type SQL } from "drizzle-orm"
import { unionAll } from "drizzle-orm/pg-core"
import type { Database } from "../../../db/database.js"
import { gameSession } from "../../../db/schema/index.js"
import type { CurrentSessionReader } from "../application/ports/current-session-reader.js"
import type {
  OpenGame,
  OpenGamesReader,
} from "../application/ports/open-games-reader.js"
import type { SessionFinder } from "../application/ports/session-finder.js"
import type { SessionRef } from "../application/session-ref.js"
import {
  GAME_STATUSES,
  NOT_STARTED_STATUSES,
  type SessionStatus,
} from "../domain/session-status.js"
import type { Session, SessionConfig } from "../domain/session.js"
import {
  isInProgress,
  isOfGroup,
  isOpen,
  isSession,
  selectGroupConfig,
  selectSessions,
} from "./session-rows.js"

export class DrizzleSessionReader
  implements SessionFinder, CurrentSessionReader, OpenGamesReader
{
  constructor(private readonly db: Database) {}

  async find(ref: SessionRef): Promise<Session | null> {
    const [found] = await selectSessions(this.db).where(isSession(ref))
    return found ?? null
  }

  listCandidates(groupId: string, now: Date): Promise<Session[]> {
    const { startsAt } = gameSession
    const isNotStarted = isIn(groupId, NOT_STARTED_STATUSES)
    return unionAll(
      selectSessions(this.db).where(isInProgress(groupId)).limit(1),
      selectSessions(this.db)
        .where(and(isNotStarted, lte(startsAt, now)))
        .orderBy(desc(startsAt))
        .limit(1),
      selectSessions(this.db)
        .where(and(isNotStarted, gt(startsAt, now)))
        .orderBy(asc(startsAt))
        .limit(1)
    )
  }

  listOpen(groupId: string): Promise<OpenGame[]> {
    return this.db
      .select({
        id: gameSession.id,
        status: gameSession.status,
        venueId: gameSession.venueId,
      })
      .from(gameSession)
      .where(and(isOfGroup(groupId), isOpen()))
      .orderBy(asc(gameSession.id))
  }

  async findLatestStart(groupId: string): Promise<Date | null> {
    const [latest] = await this.db
      .select({ startsAt: gameSession.startsAt })
      .from(gameSession)
      .where(isIn(groupId, GAME_STATUSES))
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
