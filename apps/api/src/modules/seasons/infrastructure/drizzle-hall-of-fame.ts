import { and, asc, desc, eq } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import {
  gameSession,
  matchPlayer,
  sessionStanding,
  team,
} from "../../../db/schema/index.js"
import type {
  ChampionPlayer,
  ChampionTeam,
  ClosedSession,
  HallOfFameReader,
} from "../application/ports/hall-of-fame-reader.js"
import type { SeasonRef } from "../domain/season.js"
import { isInSeason } from "./season-rows.js"

export class DrizzleHallOfFame implements HallOfFameReader {
  constructor(private readonly db: Database) {}

  listClosedSessions(ref: SeasonRef): Promise<ClosedSession[]> {
    return this.db
      .select({
        id: gameSession.id,
        startsAt: gameSession.startsAt,
        championPhotoKey: gameSession.championPhotoKey,
      })
      .from(gameSession)
      .where(isClosedIn(ref))
      .orderBy(desc(gameSession.startsAt), desc(gameSession.id))
  }

  listChampionTeams(ref: SeasonRef): Promise<ChampionTeam[]> {
    return this.db
      .select({
        sessionId: team.sessionId,
        id: team.id,
        name: team.name,
        colorName: team.colorName,
        colorHex: team.colorHex,
      })
      .from(sessionStanding)
      .innerJoin(gameSession, isSessionOfStanding())
      .innerJoin(
        team,
        and(
          eq(team.groupId, sessionStanding.groupId),
          eq(team.id, sessionStanding.teamId)
        )
      )
      .where(and(isClosedIn(ref), eq(sessionStanding.isChampion, true)))
      .orderBy(asc(team.position))
  }

  listChampionPlayers(ref: SeasonRef): Promise<ChampionPlayer[]> {
    return this.db
      .selectDistinct({
        teamId: matchPlayer.teamId,
        playerId: matchPlayer.playerId,
      })
      .from(sessionStanding)
      .innerJoin(gameSession, isSessionOfStanding())
      .innerJoin(
        matchPlayer,
        and(
          eq(matchPlayer.groupId, sessionStanding.groupId),
          eq(matchPlayer.sessionId, sessionStanding.sessionId),
          eq(matchPlayer.teamId, sessionStanding.teamId)
        )
      )
      .where(and(isClosedIn(ref), eq(sessionStanding.isChampion, true)))
  }
}

function isClosedIn(ref: SeasonRef) {
  return and(isInSeason(ref), eq(gameSession.status, "closed"))
}

function isSessionOfStanding() {
  return and(
    eq(gameSession.groupId, sessionStanding.groupId),
    eq(gameSession.id, sessionStanding.sessionId)
  )
}
