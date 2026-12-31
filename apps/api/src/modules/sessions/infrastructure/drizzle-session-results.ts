import type { EloChange, TeamStanding } from "@meujogo/engines"
import { and, asc, eq, isNull, type SQL } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import {
  gameSession,
  matchPlayer,
  player,
  sessionElo,
  sessionStanding,
  team,
} from "../../../db/schema/index.js"
import type { ClosingReader } from "../application/ports/closing-reader.js"
import type {
  SessionResultReader,
  SessionResultWriter,
} from "../application/ports/session-result-store.js"
import type { SessionRef } from "../application/session-ref.js"
import type { SavedResult, Stay } from "../application/session-result.js"
import { isSession } from "./session-rows.js"

export class DrizzleSessionResults
  implements SessionResultReader, SessionResultWriter, ClosingReader
{
  constructor(private readonly db: Database) {}

  async findResult(ref: SessionRef): Promise<SavedResult | null> {
    const [session] = await this.db
      .select({ closedAt: gameSession.closedAt })
      .from(gameSession)
      .where(and(isSession(ref), eq(gameSession.status, "closed")))
    if (!session?.closedAt) return null
    return {
      closedAt: session.closedAt,
      standings: await this.listStandings(ref),
      elo: await this.listEloChanges(ref),
    }
  }

  /** As they were recorded, which settles two entries at the same second. */
  listStays({ groupId, sessionId }: SessionRef): Promise<Stay[]> {
    return this.db
      .select({
        matchId: matchPlayer.matchId,
        playerId: matchPlayer.playerId,
        teamId: matchPlayer.teamId,
        role: matchPlayer.role,
        enteredAtS: matchPlayer.enteredAtS,
      })
      .from(matchPlayer)
      .where(
        and(
          eq(matchPlayer.groupId, groupId),
          eq(matchPlayer.sessionId, sessionId)
        )
      )
      .orderBy(asc(matchPlayer.createdAt), asc(matchPlayer.id))
  }

  async listUnratedIds(groupId: string): Promise<ReadonlySet<string>> {
    const rows = await this.db
      .select({ id: player.id })
      .from(player)
      .where(
        and(
          eq(player.groupId, groupId),
          isNull(player.attributesRatedAt),
          isNull(player.removedAt)
        )
      )
    return new Set(rows.map(({ id }) => id))
  }

  async saveStandings(
    { groupId, sessionId }: SessionRef,
    standings: readonly TeamStanding[]
  ): Promise<void> {
    await this.db.insert(sessionStanding).values(
      standings.map((standing) => ({
        ...{ groupId, sessionId, teamId: standing.teamId },
        position: standing.position,
        points: standing.points,
        wins: standing.wins,
        draws: standing.draws,
        losses: standing.losses,
        goalsFor: standing.goalsFor,
        goalsAgainst: standing.goalsAgainst,
        isChampion: standing.isChampion,
      }))
    )
  }

  async saveElo(
    { groupId, sessionId }: SessionRef,
    changes: readonly EloChange[]
  ): Promise<void> {
    if (changes.length === 0) return
    await this.db.insert(sessionElo).values(
      changes.map(({ playerId, before, delta, after }) => ({
        ...{ groupId, sessionId, playerId, delta },
        ...{ eloBefore: before, eloAfter: after },
      }))
    )
  }

  async applyElo(ref: SessionRef): Promise<void> {
    await this.db
      .update(player)
      .set({ elo: sessionElo.eloAfter })
      .from(sessionElo)
      .where(
        and(
          isEloOf(ref),
          eq(player.groupId, sessionElo.groupId),
          eq(player.id, sessionElo.playerId)
        )
      )
  }

  async closeSession(ref: SessionRef, closedAt: Date): Promise<void> {
    await this.db
      .update(gameSession)
      .set({ status: "closed", closedAt })
      .where(isSession(ref))
  }

  private async listStandings({
    groupId,
    sessionId,
  }: SessionRef): Promise<TeamStanding[]> {
    const rows = await this.db
      .select({
        teamId: sessionStanding.teamId,
        position: sessionStanding.position,
        points: sessionStanding.points,
        wins: sessionStanding.wins,
        draws: sessionStanding.draws,
        losses: sessionStanding.losses,
        goalsFor: sessionStanding.goalsFor,
        goalsAgainst: sessionStanding.goalsAgainst,
        isChampion: sessionStanding.isChampion,
      })
      .from(sessionStanding)
      .innerJoin(
        team,
        and(
          eq(team.groupId, sessionStanding.groupId),
          eq(team.id, sessionStanding.teamId)
        )
      )
      .where(
        and(
          eq(sessionStanding.groupId, groupId),
          eq(sessionStanding.sessionId, sessionId)
        )
      )
      // Tied teams keep the order of the session.
      .orderBy(asc(sessionStanding.position), asc(team.position))
    return rows.map((row) => ({
      ...row,
      matches: row.wins + row.draws + row.losses,
      goalDifference: row.goalsFor - row.goalsAgainst,
    }))
  }

  private listEloChanges(ref: SessionRef): Promise<EloChange[]> {
    return this.db
      .select({
        playerId: sessionElo.playerId,
        before: sessionElo.eloBefore,
        delta: sessionElo.delta,
        after: sessionElo.eloAfter,
      })
      .from(sessionElo)
      .where(isEloOf(ref))
      .orderBy(asc(sessionElo.playerId))
  }
}

function isEloOf({ groupId, sessionId }: SessionRef): SQL | undefined {
  return and(
    eq(sessionElo.groupId, groupId),
    eq(sessionElo.sessionId, sessionId)
  )
}
