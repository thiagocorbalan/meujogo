import { and, eq } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import { gameSession } from "../../../db/schema/index.js"
import type { SessionDirectory } from "../application/ports/session-directory.js"

export class DrizzleSessionDirectory implements SessionDirectory {
  constructor(private readonly db: Database) {}

  async has({
    groupId,
    sessionId,
  }: {
    groupId: string
    sessionId: string
  }): Promise<boolean> {
    const [found] = await this.db
      .select({ id: gameSession.id })
      .from(gameSession)
      .where(
        and(eq(gameSession.groupId, groupId), eq(gameSession.id, sessionId))
      )
    return found !== undefined
  }
}
