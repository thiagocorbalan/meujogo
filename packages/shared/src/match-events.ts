import { z } from "zod"
import {
  MAX_PAUSES,
  PAUSE_INVALID,
  PLAYED_SECOND_INVALID,
  secondsSchema,
} from "./played-seconds.ts"
import { goalkeeperSlotSchema } from "./setup.ts"

const EVENT_INVALID = "Lance inválido."
const PLAYER_INVALID = "Jogador inválido."
const PENALTY_INVALID = "Diga se o gol foi de pênalti."
const OWN_GOAL_INVALID = "Diga se o gol foi contra."
const RESULT_INVALID = "Escolha o resultado do pênalti."

/** What each field of an event says when it is refused, by the schema or by the server. */
export const EVENT_FIELD_TEXTS = {
  clientEventId: EVENT_INVALID,
  minuteS: "O minuto não pode passar do tempo jogado.",
} as const

export const matchEventTypeSchema = z.enum([
  "goal",
  "own_goal",
  "missed_penalty",
  "substitution",
  "goalkeeper_change",
  "injury",
])

const penaltyResults = ["saved", "off_target"] as const

/** Why somebody was changed, when it was not an injury. */
export const changeReasonSchema = z.enum(["fatigue", "rotation", "none"])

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
  recordedEventSchema.extend({
    type: z.literal("substitution"),
    /** Who came in for `playerId`. */
    relatedPlayerId: z.uuid(),
    reason: changeReasonSchema,
    /** Only for this match: the teams of the session stay the same. */
    isTemporary: z.boolean(),
  }),
  recordedEventSchema.extend({
    type: z.literal("injury"),
    /** Who came in for `playerId`, when there was somebody. */
    relatedPlayerId: z.uuid().nullable(),
  }),
  recordedEventSchema.extend({
    type: z.literal("goalkeeper_change"),
    /** The goal, defended by `teamId`, where `playerId` is now. */
    slot: goalkeeperSlotSchema,
    /** Who left the goal, when it was not empty. */
    relatedPlayerId: z.uuid().nullable(),
    /** Who took the place of `playerId` in the line. */
    replacementPlayerId: z.uuid().nullable(),
    /** After the end of this match, for the next one. */
    isBetweenMatches: z.boolean(),
  }),
])

// One spelling per id, so that a repeated one is found.
export const playerIdSchema = z.uuid(PLAYER_INVALID).toLowerCase()

export const eventIdSchema = z.uuid(EVENT_INVALID).toLowerCase()

const isPenaltySchema = z.boolean(PENALTY_INVALID)
const resultSchema = z.enum(penaltyResults, RESULT_INVALID)

/** When something happened, as the device saw it. */
export const seenSecondShape = {
  /** The played time on the device when it happened. */
  playedS: secondsSchema(PLAYED_SECOND_INVALID),
  /** The `clientEventId` of the pauses that the device knew when it read `playedS`. */
  seenPauses: z
    .array(z.uuid(PAUSE_INVALID).toLowerCase(), PAUSE_INVALID)
    .max(MAX_PAUSES, PAUSE_INVALID),
}

const newEventSchema = z.object({
  clientEventId: eventIdSchema,
  ...seenSecondShape,
  playerId: playerIdSchema,
})

export const recordEventRequestSchema = z.discriminatedUnion(
  "type",
  [
    newEventSchema.extend({
      type: z.literal("goal"),
      isPenalty: isPenaltySchema,
      assistPlayerId: playerIdSchema.optional(),
    }),
    newEventSchema.extend({ type: z.literal("own_goal") }),
    newEventSchema.extend({
      type: z.literal("missed_penalty"),
      result: resultSchema,
    }),
  ],
  { error: unknownTypeText }
)

export const setAssistRequestSchema = z.object({
  assistPlayerId: playerIdSchema,
})

/** Which event to undo, so that a repeated request does not undo another one. */
export const undoEventQuerySchema = z.object({ clientEventId: eventIdSchema })

const correctedEventSchema = z.object({
  /** Of the event that takes the place of the corrected one. */
  clientEventId: eventIdSchema,
  playerId: playerIdSchema,
})

/** The event as it has to be. The minute and the match stay the same. */
export const correctEventRequestSchema = z.discriminatedUnion(
  "type",
  [
    correctedEventSchema.extend({
      type: z.literal("goal"),
      isPenalty: isPenaltySchema,
      /** Left out, it stays as the server has it. `null` takes it away. */
      assistPlayerId: playerIdSchema.nullable().optional(),
    }),
    correctedEventSchema.extend({ type: z.literal("own_goal") }),
    correctedEventSchema.extend({
      type: z.literal("missed_penalty"),
      result: resultSchema,
    }),
  ],
  { error: unknownTypeText }
)

export const lateGoalRequestSchema = z
  .object({
    clientEventId: eventIdSchema,
    playerId: playerIdSchema,
    assistPlayerId: playerIdSchema.nullable(),
    isPenalty: isPenaltySchema,
    isOwnGoal: z.boolean(OWN_GOAL_INVALID),
    /** In seconds of played time. Left out when nobody knows it. */
    minuteS: secondsSchema(EVENT_FIELD_TEXTS.minuteS).optional(),
  })
  .refine(({ isOwnGoal, isPenalty }) => !(isOwnGoal && isPenalty), {
    path: ["isPenalty"],
    error: "Gol contra não é de pênalti.",
  })
  .refine(
    ({ isOwnGoal, assistPlayerId }) => !isOwnGoal || assistPlayerId === null,
    { path: ["assistPlayerId"], error: "Gol contra não tem assistência." }
  )

function unknownTypeText({ code }: { readonly code?: string | undefined }) {
  return code === "invalid_union" ? EVENT_INVALID : undefined
}

export type MatchEvent = z.infer<typeof matchEventSchema>
export type Score = z.infer<typeof scoreSchema>
export type RecordEventRequest = z.infer<typeof recordEventRequestSchema>
export type SetAssistRequest = z.infer<typeof setAssistRequestSchema>
export type UndoEventQuery = z.infer<typeof undoEventQuerySchema>
export type CorrectEventRequest = z.infer<typeof correctEventRequestSchema>
export type LateGoalRequest = z.infer<typeof lateGoalRequestSchema>
