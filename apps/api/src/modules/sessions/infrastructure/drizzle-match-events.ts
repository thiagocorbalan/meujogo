import {
  SCORING_TYPES,
  type MatchEvent,
  type ScoringEvent,
} from "@meujogo/engines"
import { and, asc, eq, inArray, isNull, type SQL } from "drizzle-orm"
import { z } from "zod"
import type { Database } from "../../../db/database.js"
import { isForeignKeyViolation } from "../../../db/postgres-error.js"
import { matchEvent } from "../../../db/schema/index.js"
import { UnauthenticatedError } from "../../../kernel/domain-error.js"
import type {
  EventMinute,
  EventRecord,
  EventVoid,
  MatchEventReader,
  MatchEventWriter,
  StoredEvent,
} from "../application/ports/match-event-store.js"
import type { MatchRef } from "../application/ports/match-store.js"
import type { SessionRef } from "../application/session-ref.js"
import type { SquadRecord } from "../domain/squad-record.js"

const recordedSchema = z.object({
  clientEventId: z.string(),
  minuteS: z.number().nullable(),
  teamId: z.string(),
  playerId: z.string(),
  isVoided: z.boolean(),
  recordedBy: z.string().nullable(),
  voidedBy: z.string().nullable(),
  replaces: z.string().nullable().default(null),
})

const eventSchema = z.discriminatedUnion("type", [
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
  recordedSchema.extend({
    type: z.literal("substitution"),
    relatedPlayerId: z.string(),
    reason: z.enum(["fatigue", "rotation", "none"]),
    isTemporary: z.boolean(),
  }),
  recordedSchema.extend({
    type: z.literal("injury"),
    relatedPlayerId: z.string().nullable(),
  }),
  recordedSchema.extend({
    type: z.literal("goalkeeper_change"),
    relatedPlayerId: z.string().nullable(),
    slot: z.union([
      z.object({ side: z.enum(["a", "b"]) }),
      z.object({ teamId: z.string() }),
    ]),
    replacementPlayerId: z.string().nullable(),
    isBetweenMatches: z.boolean(),
  }),
])

const placeSchema = z.object({
  answer: z.enum(["confirmed", "queued", "injured", "declined"]).nullable(),
  queuePosition: z.number().nullable(),
  teamId: z.string().nullable(),
})

const squadRecordSchema = z.object({
  places: z.array(
    z.object({
      sessionId: z.string(),
      playerId: z.string(),
      before: placeSchema,
      after: placeSchema,
      previousTeamSize: z.number().nullable(),
    })
  ),
  injuredAt: z.coerce.date().nullable(),
})

/** The table also has types that are not read here, and none of them may pass for another. */
const READ_TYPES = [
  "goal",
  "own_goal",
  "missed_penalty",
  "substitution",
  "injury",
  "goalkeeper_change",
] as const satisfies readonly MatchEvent["type"][]

const scoringSchema = z.object({
  type: z.enum(SCORING_TYPES),
  teamId: z.string(),
})

const RECORDED_BY_KEY = "match_event_created_by_user_id_fk"
const VOIDED_BY_KEY = "match_event_voided_by_user_id_fk"

export class DrizzleMatchEvents implements MatchEventReader, MatchEventWriter {
  constructor(private readonly db: Database) {}

  async listEvents(ref: MatchRef): Promise<StoredEvent[]> {
    const rows = await this.select(ref)
    return rows.map(toEvent)
  }

  async listScoringEvents(
    ref: SessionRef
  ): Promise<Map<string, ScoringEvent[]>> {
    const rows = await this.db
      .select({
        matchId: matchEvent.matchId,
        type: matchEvent.type,
        teamId: matchEvent.teamId,
      })
      .from(matchEvent)
      .where(
        and(
          isInSession(ref),
          inArray(matchEvent.type, [...SCORING_TYPES]),
          isNull(matchEvent.voidedAt)
        )
      )
    const byMatch = new Map<string, ScoringEvent[]>()
    for (const { matchId, ...row } of rows) {
      const event = scoringSchema.parse(row)
      const events = byMatch.get(matchId)
      if (events) events.push(event)
      else byMatch.set(matchId, [event])
    }
    return byMatch
  }

  async hasEvent(ref: SessionRef, eventId: string): Promise<boolean> {
    const rows = await this.db
      .select({ id: matchEvent.id })
      .from(matchEvent)
      .where(and(isInSession(ref), eq(matchEvent.clientEventId, eventId)))
      .limit(1)
    return rows.length > 0
  }

  async readSquadRecord(
    ref: MatchRef,
    eventId: string
  ): Promise<SquadRecord | null> {
    const [found] = await this.db
      .select({ payload: matchEvent.payload })
      .from(matchEvent)
      .where(and(isInMatch(ref), eq(matchEvent.clientEventId, eventId)))
    const squad = found?.payload["squad"]
    return squad === undefined ? null : squadRecordSchema.parse(squad)
  }

  async recordEvent(
    { groupId, sessionId, matchId }: MatchRef,
    event: MatchEvent,
    { recordedBy, recordedAt, replaces, squad }: EventRecord
  ): Promise<void> {
    const { clientEventId, type, minuteS, teamId, playerId, relatedPlayerId } =
      event
    await this.db
      .insert(matchEvent)
      .values({
        groupId,
        sessionId,
        matchId,
        clientEventId,
        type,
        minuteS,
        teamId,
        playerId,
        relatedPlayerId,
        payload: {
          ...payloadOf(event),
          ...(replaces && { replaces }),
          ...(squad && { squad }),
        },
        createdBy: recordedBy,
        createdAt: recordedAt,
      })
      .onConflictDoNothing({
        target: [matchEvent.matchId, matchEvent.clientEventId],
      })
      .catch(unlessAccountIsGone(RECORDED_BY_KEY))
  }

  async voidEvent(
    ref: MatchRef,
    eventId: string,
    { voidedBy, voidedAt }: EventVoid
  ): Promise<void> {
    await this.db
      .update(matchEvent)
      .set({ voidedBy, voidedAt })
      .where(
        and(
          isInMatch(ref),
          eq(matchEvent.clientEventId, eventId),
          isNull(matchEvent.voidedAt)
        )
      )
      .catch(unlessAccountIsGone(VOIDED_BY_KEY))
  }

  async correctMinutes(
    ref: MatchRef,
    minutes: readonly EventMinute[]
  ): Promise<void> {
    for (const { clientEventId, minuteS } of minutes) {
      await this.db
        .update(matchEvent)
        .set({ minuteS })
        .where(and(isInMatch(ref), eq(matchEvent.clientEventId, clientEventId)))
    }
  }

  async saveAssist(
    ref: MatchRef,
    goalEventId: string,
    assistPlayerId: string
  ): Promise<void> {
    await this.db
      .update(matchEvent)
      .set({ relatedPlayerId: assistPlayerId })
      .where(
        and(
          isInMatch(ref),
          eq(matchEvent.clientEventId, goalEventId),
          eq(matchEvent.type, "goal"),
          isNull(matchEvent.relatedPlayerId)
        )
      )
  }

  private select(ref: MatchRef) {
    return this.db
      .select({
        clientEventId: matchEvent.clientEventId,
        type: matchEvent.type,
        minuteS: matchEvent.minuteS,
        teamId: matchEvent.teamId,
        playerId: matchEvent.playerId,
        relatedPlayerId: matchEvent.relatedPlayerId,
        payload: matchEvent.payload,
        recordedBy: matchEvent.createdBy,
        voidedAt: matchEvent.voidedAt,
        voidedBy: matchEvent.voidedBy,
      })
      .from(matchEvent)
      .where(and(isInMatch(ref), inArray(matchEvent.type, [...READ_TYPES])))
      .orderBy(asc(matchEvent.createdAt), asc(matchEvent.id))
  }
}

type EventRow = Awaited<ReturnType<DrizzleMatchEvents["select"]>>[number]

function toEvent({ payload, voidedAt, ...row }: EventRow): StoredEvent {
  return eventSchema.parse({ ...payload, ...row, isVoided: voidedAt !== null })
}

/** Whoever deleted the account in the meantime has to sign in again. */
function unlessAccountIsGone(accountKey: string) {
  return (error: unknown): never => {
    if (isForeignKeyViolation(error, accountKey)) {
      throw new UnauthenticatedError()
    }
    throw error
  }
}

function payloadOf(event: MatchEvent): Readonly<Record<string, unknown>> {
  switch (event.type) {
    case "goal":
      return { isPenalty: event.isPenalty }
    case "own_goal":
      return {}
    case "missed_penalty":
      return { result: event.result }
    case "substitution":
      return { reason: event.reason, isTemporary: event.isTemporary }
    case "injury":
      return {}
    case "goalkeeper_change": {
      const { slot, replacementPlayerId, isBetweenMatches } = event
      return { slot, replacementPlayerId, isBetweenMatches }
    }
  }
}

function isInSession({ groupId, sessionId }: SessionRef): SQL | undefined {
  return and(
    eq(matchEvent.groupId, groupId),
    eq(matchEvent.sessionId, sessionId)
  )
}

function isInMatch({ matchId, ...ref }: MatchRef): SQL | undefined {
  return and(isInSession(ref), eq(matchEvent.matchId, matchId))
}
