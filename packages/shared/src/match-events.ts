import { z } from "zod"
import {
  MAX_PAUSES,
  PAUSE_INVALID,
  PLAYED_SECOND_INVALID,
  secondsSchema,
} from "./played-seconds.ts"

const EVENT_INVALID = "Lance inválido."
const PLAYER_INVALID = "Jogador inválido."
const PENALTY_INVALID = "Diga se o gol foi de pênalti."
const RESULT_INVALID = "Escolha o resultado do pênalti."

export const matchEventTypeSchema = z.enum([
  "goal",
  "own_goal",
  "missed_penalty",
  "substitution",
  "goalkeeper_change",
  "injury",
])

const penaltyResults = ["saved", "off_target"] as const

const goalsSchema = z.int().min(0)

/** Team A plays on side `a`. */
export const scoreSchema = z.object({ a: goalsSchema, b: goalsSchema })

const recordedEventSchema = z.object({
  /** The `clientEventId`, by which the device knows an event it has not sent yet. */
  id: z.uuid(),
  /** In seconds of played time. `null` when nobody knows it. */
  minuteS: z.int().min(0).nullable(),
  /** Of who did it, also in an own goal. */
  teamId: z.uuid(),
  playerId: z.uuid(),
  recordedByMe: z.boolean(),
})

export const matchEventSchema = z.discriminatedUnion("type", [
  recordedEventSchema.extend({
    type: z.literal("goal"),
    isPenalty: z.boolean(),
    /** Who assisted. */
    relatedPlayerId: z.uuid().nullable(),
  }),
  recordedEventSchema.extend({
    type: z.literal("own_goal"),
    relatedPlayerId: z.null(),
  }),
  recordedEventSchema.extend({
    type: z.literal("missed_penalty"),
    result: z.enum(penaltyResults),
    /** The goalkeeper who saved it, when there was one. */
    relatedPlayerId: z.uuid().nullable(),
  }),
])

// One spelling per id, so that a repeated one is found.
const playerIdSchema = z.uuid(PLAYER_INVALID).toLowerCase()

const newEventSchema = z.object({
  clientEventId: z.uuid(EVENT_INVALID).toLowerCase(),
  /** The played time on the device when it happened. */
  playedS: secondsSchema(PLAYED_SECOND_INVALID),
  /** The `clientEventId` of the pauses that the device knew when it read `playedS`. */
  seenPauses: z
    .array(z.uuid(PAUSE_INVALID).toLowerCase(), PAUSE_INVALID)
    .max(MAX_PAUSES, PAUSE_INVALID),
  playerId: playerIdSchema,
})

export const recordEventRequestSchema = z.discriminatedUnion(
  "type",
  [
    newEventSchema.extend({
      type: z.literal("goal"),
      isPenalty: z.boolean(PENALTY_INVALID),
      assistPlayerId: playerIdSchema.optional(),
    }),
    newEventSchema.extend({ type: z.literal("own_goal") }),
    newEventSchema.extend({
      type: z.literal("missed_penalty"),
      result: z.enum(penaltyResults, RESULT_INVALID),
    }),
  ],
  {
    error: ({ code }) => (code === "invalid_union" ? EVENT_INVALID : undefined),
  }
)

export const setAssistRequestSchema = z.object({
  assistPlayerId: playerIdSchema,
})

export type MatchEvent = z.infer<typeof matchEventSchema>
export type Score = z.infer<typeof scoreSchema>
export type RecordEventRequest = z.infer<typeof recordEventRequestSchema>
export type SetAssistRequest = z.infer<typeof setAssistRequestSchema>
