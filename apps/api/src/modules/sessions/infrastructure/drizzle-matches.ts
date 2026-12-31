import { and, asc, eq, inArray, isNull, sql, type SQL } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import {
  isForeignKeyViolation,
  isUniqueViolation,
} from "../../../db/postgres-error.js"
import {
  MATCH_NUMBER_KEY,
  OPEN_MATCH_KEY,
  SESSION_IN_PROGRESS_KEY,
  gameSession,
  match,
  matchPause,
  matchPlayer,
  user,
} from "../../../db/schema/index.js"
import { UnauthenticatedError } from "../../../kernel/domain-error.js"
import type {
  MatchEnd,
  MatchReader,
  MatchRef,
  MatchWriter,
  NewMatch,
  Participation,
  ParticipationChanges,
  StaySeconds,
} from "../application/ports/match-store.js"
import type { SessionRef } from "../application/session-ref.js"
import { MatchInProgressError } from "../domain/match-errors.js"
import type { Match, MatchPause, MatchSummary } from "../domain/match.js"
import { SessionInProgressError } from "../domain/session-errors.js"
import { isMatch } from "./match-scope.js"
import { isSession } from "./session-rows.js"

const MATCH_COLUMNS = {
  id: match.id,
  number: match.number,
  status: match.status,
  teamAId: match.teamAId,
  teamBId: match.teamBId,
  advancingTeamId: match.advancingTeamId,
  queueTeamId: match.queueTeamId,
  startedAt: match.startedAt,
  endedAt: match.endedAt,
}

const ENDED_BY_KEY = "match_ended_by_user_id_fk"

export class DrizzleMatches implements MatchReader, MatchWriter {
  constructor(private readonly db: Database) {}

  listMatches({ groupId, sessionId }: SessionRef): Promise<MatchSummary[]> {
    return this.db
      .select(MATCH_COLUMNS)
      .from(match)
      .where(and(eq(match.groupId, groupId), eq(match.sessionId, sessionId)))
      .orderBy(asc(match.number))
  }

  async findMatch(ref: MatchRef): Promise<Match | null> {
    // Read after the end of the match, a pause that the end closed would seem to be in a running one.
    const pauses = await this.listPauses(ref)
    const [found] = await this.db
      .select({
        ...MATCH_COLUMNS,
        endedBy: { userId: user.id, accountName: user.name },
      })
      .from(match)
      .leftJoin(user, eq(user.id, match.endedBy))
      .where(isMatch(ref))
    return found ? { ...found, pauses } : null
  }

  listParticipations(ref: MatchRef): Promise<Participation[]> {
    return this.db
      .select({
        id: matchPlayer.id,
        playerId: matchPlayer.playerId,
        teamId: matchPlayer.teamId,
        role: matchPlayer.role,
        enteredAtS: matchPlayer.enteredAtS,
        leftAtS: matchPlayer.leftAtS,
      })
      .from(matchPlayer)
      .where(isInMatch(ref))
      .orderBy(
        asc(matchPlayer.enteredAtS),
        // Who changes twice in the same second has two rows with the same entry.
        asc(matchPlayer.createdAt),
        asc(matchPlayer.id)
      )
  }

  async startSession(ref: SessionRef): Promise<void> {
    try {
      await this.db
        .update(gameSession)
        .set({ status: "in_progress" })
        .where(isSession(ref))
    } catch (error) {
      if (isUniqueViolation(error, SESSION_IN_PROGRESS_KEY)) {
        throw new SessionInProgressError()
      }
      throw error
    }
  }

  async startMatch(
    { groupId, sessionId }: SessionRef,
    { participants, ...started }: NewMatch
  ): Promise<string> {
    const matchId = await this.insertMatch({
      groupId,
      sessionId,
      status: "in_progress",
      ...started,
    })
    await this.db.insert(matchPlayer).values(
      participants.map((participant) => ({
        groupId,
        sessionId,
        matchId,
        ...participant,
        enteredAtS: 0,
      }))
    )
    return matchId
  }

  async savePause(
    { groupId, matchId }: MatchRef,
    { clientEventId, ...instants }: MatchPause
  ): Promise<void> {
    await this.db
      .insert(matchPause)
      .values({ groupId, matchId, clientEventId, ...instants })
      .onConflictDoUpdate({
        target: [matchPause.matchId, matchPause.clientEventId],
        set: instants,
        setWhere: eq(matchPause.groupId, groupId),
      })
  }

  async endMatch(
    ref: MatchRef,
    { status, endedAt, endedBy }: MatchEnd
  ): Promise<void> {
    try {
      await this.db
        .update(match)
        .set({ status, endedAt, endedBy })
        .where(isMatch(ref))
    } catch (error) {
      // The account was deleted while its request was on the way.
      if (isForeignKeyViolation(error, ENDED_BY_KEY)) {
        throw new UnauthenticatedError()
      }
      throw error
    }
  }

  async settleMatch(
    ref: MatchRef,
    advancingTeamId: string | null
  ): Promise<void> {
    await this.db
      .update(match)
      .set({ status: "finished", advancingTeamId })
      .where(isMatch(ref))
  }

  async askTiebreak(ref: MatchRef): Promise<void> {
    await this.db
      .update(match)
      .set({ status: "awaiting_tiebreak", advancingTeamId: null })
      .where(isMatch(ref))
  }

  async reopenMatch(ref: MatchRef): Promise<void> {
    await this.db
      .update(match)
      .set({ status: "in_progress", endedAt: null, endedBy: null })
      .where(isMatch(ref))
  }

  async saveParticipations(
    ref: MatchRef,
    { removedIds, changed, entered }: ParticipationChanges
  ): Promise<void> {
    // In this order nobody is on the field twice at any step.
    if (removedIds.length > 0) {
      await this.db
        .delete(matchPlayer)
        .where(and(isInMatch(ref), inArray(matchPlayer.id, [...removedIds])))
    }
    for (const { id, leftAtS } of changed) {
      await this.db
        .update(matchPlayer)
        .set({ leftAtS })
        .where(and(isInMatch(ref), eq(matchPlayer.id, id)))
    }
    if (entered.length === 0) return
    const { groupId, sessionId, matchId } = ref
    await this.db.insert(matchPlayer).values(
      entered.map(({ playerId, teamId, role, enteredAtS }) => ({
        ...{ groupId, sessionId, matchId },
        ...{ playerId, teamId, role, enteredAtS },
      }))
    )
  }

  async correctStays(
    ref: MatchRef,
    stays: readonly StaySeconds[]
  ): Promise<void> {
    for (const { id, enteredAtS, leftAtS } of stays) {
      await this.db
        .update(matchPlayer)
        .set({ enteredAtS, leftAtS })
        .where(and(isInMatch(ref), eq(matchPlayer.id, id)))
    }
  }

  async closeParticipations(ref: MatchRef, leftAtS: number): Promise<void> {
    await this.db
      .update(matchPlayer)
      .set({ leftAtS: sql`greatest(${matchPlayer.enteredAtS}, ${leftAtS})` })
      .where(and(isInMatch(ref), isNull(matchPlayer.leftAtS)))
  }

  private listPauses({ groupId, matchId }: MatchRef): Promise<MatchPause[]> {
    return this.db
      .select({
        clientEventId: matchPause.clientEventId,
        pausedAt: matchPause.pausedAt,
        resumedAt: matchPause.resumedAt,
        resumeReceivedAt: matchPause.resumeReceivedAt,
      })
      .from(matchPause)
      .where(
        and(eq(matchPause.groupId, groupId), eq(matchPause.matchId, matchId))
      )
      .orderBy(asc(matchPause.pausedAt), asc(matchPause.resumedAt))
  }

  private async insertMatch(row: typeof match.$inferInsert): Promise<string> {
    try {
      const [created] = await this.db
        .insert(match)
        .values(row)
        .returning({ id: match.id })
      if (!created) throw new Error("Match was not created")
      return created.id
    } catch (error) {
      if (
        isUniqueViolation(error, OPEN_MATCH_KEY) ||
        isUniqueViolation(error, MATCH_NUMBER_KEY)
      ) {
        throw new MatchInProgressError()
      }
      throw error
    }
  }
}

function isInMatch({ groupId, sessionId, matchId }: MatchRef): SQL | undefined {
  return and(
    eq(matchPlayer.groupId, groupId),
    eq(matchPlayer.sessionId, sessionId),
    eq(matchPlayer.matchId, matchId)
  )
}
