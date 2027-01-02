import {
  playedSeconds,
  scoreOf,
  type ClockPause,
  type MatchEvent,
  type MatchStay,
  type PlayedMatch,
} from "@meujogo/engines"
import { and, asc, eq, inArray, isNull } from "drizzle-orm"
import { z } from "zod"
import type { Database } from "../../../db/database.js"
import {
  gameSession,
  match,
  matchEvent,
  matchPause,
  matchPlayer,
  player,
} from "../../../db/schema/index.js"
import type { SeasonHistory } from "../application/ports/season-history.js"
import type { SeasonPlayer } from "../domain/season-player.js"
import type { SeasonRef } from "../domain/season.js"
import { isInSeason } from "./season-rows.js"

const recordedSchema = z.object({
  clientEventId: z.string(),
  minuteS: z.number().nullable(),
  teamId: z.string(),
  playerId: z.string(),
  isVoided: z.literal(false),
})

/** Only what counts for the numbers of a player. */
const countedEventSchema = z.discriminatedUnion("type", [
  recordedSchema.extend({
    type: z.literal("goal"),
    relatedPlayerId: z.string().nullable(),
    isPenalty: z.boolean(),
  }),
  recordedSchema.extend({
    type: z.literal("own_goal"),
    relatedPlayerId: z.null(),
  }),
  recordedSchema.extend({
    type: z.literal("missed_penalty"),
    relatedPlayerId: z.string().nullable(),
    result: z.enum(["saved", "off_target"]),
  }),
])

const COUNTED_TYPES = [
  "goal",
  "own_goal",
  "missed_penalty",
] as const satisfies readonly MatchEvent["type"][]

export class DrizzleSeasonHistory implements SeasonHistory {
  constructor(private readonly db: Database) {}

  async listMatches(ref: SeasonRef): Promise<PlayedMatch[]> {
    const rows = await this.listFinished(ref)
    const pauses = await this.pausesByMatch(ref)
    const stays = await this.staysByMatch(ref)
    const events = await this.eventsByMatch(ref)
    return rows.map(({ startedAt, endedAt, ...played }) => {
      if (!endedAt) throw new Error("Finished match without an end")
      const matchEvents = events.get(played.id) ?? []
      const { a, b } = scoreOf(matchEvents, played)
      const clock = {
        startedAt: startedAt.getTime(),
        endedAt: endedAt.getTime(),
        pauses: pauses.get(played.id) ?? [],
      }
      return {
        ...played,
        goalsA: a,
        goalsB: b,
        playedS: playedSeconds(clock, clock.endedAt),
        stays: stays.get(played.id) ?? [],
        events: matchEvents,
      }
    })
  }

  listPlayers(groupId: string): Promise<SeasonPlayer[]> {
    return this.db
      .select({
        id: player.id,
        userId: player.userId,
        name: player.name,
        nickname: player.nickname,
        avatarKey: player.avatarKey,
        position: player.position,
        type: player.type,
        status: player.status,
        elo: player.elo,
      })
      .from(player)
      .where(eq(player.groupId, groupId))
      .orderBy(asc(player.name), asc(player.id))
  }

  private listFinished(ref: SeasonRef) {
    return this.db
      .select({
        id: match.id,
        teamAId: match.teamAId,
        teamBId: match.teamBId,
        startedAt: match.startedAt,
        endedAt: match.endedAt,
      })
      .from(match)
      .where(
        and(
          eq(match.groupId, ref.groupId),
          inArray(match.sessionId, this.closedSessionsOf(ref)),
          eq(match.status, "finished")
        )
      )
      .orderBy(asc(match.startedAt), asc(match.id))
  }

  private async pausesByMatch(
    ref: SeasonRef
  ): Promise<Map<string, ClockPause[]>> {
    const rows = await this.db
      .select({
        matchId: matchPause.matchId,
        clientEventId: matchPause.clientEventId,
        pausedAt: matchPause.pausedAt,
        resumedAt: matchPause.resumedAt,
      })
      .from(matchPause)
      .innerJoin(
        match,
        and(
          eq(match.groupId, matchPause.groupId),
          eq(match.id, matchPause.matchId)
        )
      )
      .where(
        and(
          eq(matchPause.groupId, ref.groupId),
          inArray(match.sessionId, this.closedSessionsOf(ref))
        )
      )
    return byMatch(rows, ({ clientEventId, pausedAt, resumedAt }) => ({
      clientEventId,
      pausedAt: pausedAt.getTime(),
      resumedAt: resumedAt && resumedAt.getTime(),
    }))
  }

  private async staysByMatch(
    ref: SeasonRef
  ): Promise<Map<string, MatchStay[]>> {
    const rows = await this.db
      .select({
        matchId: matchPlayer.matchId,
        playerId: matchPlayer.playerId,
        teamId: matchPlayer.teamId,
        role: matchPlayer.role,
        enteredAtS: matchPlayer.enteredAtS,
        leftAtS: matchPlayer.leftAtS,
      })
      .from(matchPlayer)
      .where(
        and(
          eq(matchPlayer.groupId, ref.groupId),
          inArray(matchPlayer.sessionId, this.closedSessionsOf(ref))
        )
      )
      // As they were recorded, which settles two entries at the same second.
      .orderBy(asc(matchPlayer.createdAt), asc(matchPlayer.id))
    return byMatch(rows, (stay) => stay)
  }

  private async eventsByMatch(
    ref: SeasonRef
  ): Promise<Map<string, MatchEvent[]>> {
    const rows = await this.db
      .select({
        matchId: matchEvent.matchId,
        clientEventId: matchEvent.clientEventId,
        type: matchEvent.type,
        minuteS: matchEvent.minuteS,
        teamId: matchEvent.teamId,
        playerId: matchEvent.playerId,
        relatedPlayerId: matchEvent.relatedPlayerId,
        payload: matchEvent.payload,
      })
      .from(matchEvent)
      .where(
        and(
          eq(matchEvent.groupId, ref.groupId),
          inArray(matchEvent.sessionId, this.closedSessionsOf(ref)),
          inArray(matchEvent.type, [...COUNTED_TYPES]),
          isNull(matchEvent.voidedAt)
        )
      )
      .orderBy(asc(matchEvent.createdAt), asc(matchEvent.id))
    return byMatch(rows, ({ payload, ...event }) =>
      countedEventSchema.parse({ ...payload, ...event, isVoided: false })
    )
  }

  private closedSessionsOf(ref: SeasonRef) {
    return this.db
      .select({ id: gameSession.id })
      .from(gameSession)
      .where(and(isInSeason(ref), eq(gameSession.status, "closed")))
  }
}

function byMatch<Row extends { readonly matchId: string }, Item>(
  rows: readonly Row[],
  toItem: (row: Row) => Item
): Map<string, Item[]> {
  const items = new Map<string, Item[]>()
  for (const row of rows) {
    const known = items.get(row.matchId)
    if (known) known.push(toItem(row))
    else items.set(row.matchId, [toItem(row)])
  }
  return items
}
