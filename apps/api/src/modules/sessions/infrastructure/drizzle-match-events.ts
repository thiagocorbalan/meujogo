import type { MatchEvent, ScoringEvent } from "@meujogo/engines"
import { and, asc, eq, inArray, isNull, type SQL } from "drizzle-orm"
import { z } from "zod"
import type { Database } from "../../../db/database.js"
import { isForeignKeyViolation } from "../../../db/postgres-error.js"
import { matchEvent } from "../../../db/schema/index.js"
import { UnauthenticatedError } from "../../../kernel/domain-error.js"
import type {
  EventRecord,
  MatchEventReader,
  MatchEventWriter,
  StoredEvent,
} from "../application/ports/match-event-store.js"
import type { MatchRef } from "../application/ports/match-store.js"
import type { SessionRef } from "../application/session-ref.js"

const recordedSchema = z.object({
  clientEventId: z.string(),
  minuteS: z.number().nullable(),
  teamId: z.string(),
  playerId: z.string(),
  isVoided: z.boolean(),
  recordedBy: z.string().nullable(),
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
])

/** The table also has types that are not read here, and none of them may pass for another. */
const READ_TYPES = [
  "goal",
  "own_goal",
  "missed_penalty",
] as const satisfies readonly MatchEvent["type"][]

/** The ones that change the score. */
const SCORING_TYPES = ["goal", "own_goal"] as const

const scoringSchema = z.object({
  type: z.enum(SCORING_TYPES),
  teamId: z.string(),
})

const RECORDED_BY_KEY = "match_event_created_by_user_id_fk"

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
      const event = { ...scoringSchema.parse(row), isVoided: false }
      const events = byMatch.get(matchId)
      if (events) events.push(event)
      else byMatch.set(matchId, [event])
    }
    return byMatch
  }

  async recordEvent(
    { groupId, sessionId, matchId }: MatchRef,
    event: MatchEvent,
    { recordedBy, recordedAt }: EventRecord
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
        payload: payloadOf(event),
        createdBy: recordedBy,
        createdAt: recordedAt,
      })
      .onConflictDoNothing({
        target: [matchEvent.matchId, matchEvent.clientEventId],
      })
      .catch((error: unknown) => {
        if (isForeignKeyViolation(error, RECORDED_BY_KEY)) {
          throw new UnauthenticatedError()
        }
        throw error
      })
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

function payloadOf(event: MatchEvent): Readonly<Record<string, unknown>> {
  switch (event.type) {
    case "goal":
      return { isPenalty: event.isPenalty }
    case "own_goal":
      return {}
    case "missed_penalty":
      return { result: event.result }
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
