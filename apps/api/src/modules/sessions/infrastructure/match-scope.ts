import { and, eq, type SQL } from "drizzle-orm"
import { match } from "../../../db/schema/index.js"
import type { MatchRef } from "../application/ports/match-store.js"

/** The match only in its own session and group. */
export function isMatch({
  groupId,
  sessionId,
  matchId,
}: MatchRef): SQL | undefined {
  return and(
    eq(match.groupId, groupId),
    eq(match.sessionId, sessionId),
    eq(match.id, matchId)
  )
}
