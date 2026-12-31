import { z } from "zod"
import { apiErrorSchema } from "./api-error.ts"
import { playerIdentitySchema, teamIdentitySchema } from "./attendance.ts"
import { MAX_DRAW_TEAMS } from "./draw.ts"
import { GROUP_SETTINGS_RANGES } from "./group-settings.ts"
import { goalkeeperSlotSchema, setupSchema } from "./setup.ts"
import { vestColorInputSchema, vestSchema } from "./venues.ts"

const MAX_EXCHANGED = GROUP_SETTINGS_RANGES.fieldPlayersPerTeam.max
/** After the two that every session has. */
const FIRST_NEW_TEAM = GROUP_SETTINGS_RANGES.maxTeams.min + 1

const TEAM_INVALID = "Time inválido."
const SAME_TEAM = "Escolha dois times diferentes."
const PLAYER_INVALID = "Jogador inválido."
const PLAYER_REPEATED = "Este jogador está repetido."
const LEAVING_REQUIRED = "Escolha quem sai."
const ENTERING_INVALID = "Quem entra é inválido."
const TOO_MANY_PLAYERS = `São no máximo ${String(MAX_EXCHANGED)} jogadores.`
const ACTION_REQUIRED = "Escolha quem fica ou cancele."
const END_INVALID = "Fim da partida inválido."
const VEST_REQUIRED = "Escolha a cor do time."
const POSITION_INVALID = "Time novo inválido."

export const nextMatchStepSchema = z.enum([
  "tiebreak",
  "queue_team",
  "leaving",
  "ready",
  "limit_reached",
])

export const nextMatchReasonSchema = z.enum([
  "same_teams",
  "loser_leaves",
  "chosen_stays",
  "two_in_a_row",
  "winner_stays",
  "both_leave",
  "longest_on_field",
])

const positionSchema = z
  .int(POSITION_INVALID)
  .min(FIRST_NEW_TEAM, POSITION_INVALID)
  .max(MAX_DRAW_TEAMS, POSITION_INVALID)

export const nextMatchSchema = z.object({
  /** What is awaited now. `null` while a match is played, and when the session is not in progress. */
  step: nextMatchStepSchema.nullable(),
  /** The match that the choices are about. `null` before the first one. */
  lastMatchId: z.uuid().nullable(),
  /** `null` while nobody can tell: without a step, in the tiebreak and after the last match. */
  suggestion: z
    .object({
      teamA: teamIdentitySchema,
      teamB: teamIdentitySchema,
      reason: nextMatchReasonSchema,
    })
    .nullable(),
  /** From the next to play to the last. Empty without a suggestion. */
  waitingTeams: z.array(teamIdentitySchema),
  /** In order, also with who cannot enter a team now. */
  queue: z.array(playerIdentitySchema),
  /** Only in `leaving`. */
  rotation: z
    .object({
      /** Receives the queue, and is the one that the others leave. */
      team: teamIdentitySchema,
      /** After a draw, `queue-team` may still change `team`. */
      canChangeTeam: z.boolean(),
      entering: z.array(playerIdentitySchema).min(1),
      leavingCount: z.int().min(1),
      canLeave: z.array(playerIdentitySchema),
    })
    .nullable(),
  /**
   * Also while a match is played. `null` for who cannot form it, and when the
   * queue does not fill a team, the session has all of them or no match is to come.
   */
  newTeam: z
    .object({
      /** Goes back in the request, so that two operators form a single team. */
      position: positionSchema,
      /** The next free color. */
      vest: vestSchema.pick({ name: true, hex: true }),
      /** The colors that the venue has now. */
      vestSet: z.array(vestSchema),
      players: z.array(playerIdentitySchema).min(1),
    })
    .nullable(),
  /** The goals that nobody defends, of all the teams or of the two sides. */
  missingGoalkeeperSlots: z.array(goalkeeperSlotSchema),
  /**
   * Who defends and who can defend each goal in the match of the teams that were
   * asked for or, without them, of `suggestion`. `null` while no match is awaited.
   */
  goals: setupSchema
    .pick({
      goalkeepers: true,
      missingGoalkeepers: true,
      availableGoalkeepers: true,
    })
    .nullable(),
  /** `null` with the changeover off, or when no other match is awaited. May have gone by. */
  changeoverEndsAt: z.iso.datetime().nullable(),
  serverNow: z.iso.datetime(),
})

// One spelling per id, so that a repeated one is found.
const teamIdSchema = z.uuid(TEAM_INVALID).toLowerCase()
const playerIdSchema = z.uuid(PLAYER_INVALID).toLowerCase()

/** The teams that were chosen, in the place of the suggested ones. */
export const nextMatchQuerySchema = z
  .object({
    teamAId: teamIdSchema.optional(),
    teamBId: teamIdSchema.optional(),
  })
  .refine(
    ({ teamAId, teamBId }) =>
      (teamAId === undefined) === (teamBId === undefined),
    { path: ["teamBId"], error: TEAM_INVALID }
  )
  .refine(
    ({ teamAId, teamBId }) => teamAId === undefined || teamAId !== teamBId,
    { path: ["teamBId"], error: SAME_TEAM }
  )

/** The end that the screen showed, so that a late request does not settle another one. */
const seenEndedAtSchema = z.iso.datetime(END_INVALID)

export const tiebreakRequestSchema = z.discriminatedUnion(
  "action",
  [
    z.object({
      action: z.literal("advance"),
      teamId: teamIdSchema,
      endedAt: seenEndedAtSchema,
    }),
    z.object({ action: z.literal("cancel"), endedAt: seenEndedAtSchema }),
  ],
  {
    error: ({ code }) =>
      code === "invalid_union" ? ACTION_REQUIRED : undefined,
  }
)

export const queueTeamRequestSchema = z.object({
  teamId: teamIdSchema,
  /** The one that the screen had as chosen. `null` when it had none. */
  currentTeamId: teamIdSchema.nullable(),
})

/** Who the screen showed as entering, in order. */
const enteringPlayerIdsSchema = playersSchema(ENTERING_INVALID)

export const rotationRequestSchema = z.object({
  leavingPlayerIds: playersSchema(LEAVING_REQUIRED),
  enteringPlayerIds: enteringPlayerIdsSchema,
})

export const formTeamRequestSchema = z.object({
  vest: z.object(vestColorInputSchema.shape, VEST_REQUIRED),
  /** The one that `newTeam` had on the screen. */
  position: positionSchema,
  enteringPlayerIds: enteringPlayerIdsSchema,
})

export const wrongLeavingCountErrorSchema = apiErrorSchema.extend({
  code: z.literal("wrong_leaving_count"),
  details: z.object({ leavingCount: z.int().min(1) }),
})

export type NextMatchStep = z.infer<typeof nextMatchStepSchema>
export type NextMatchReason = z.infer<typeof nextMatchReasonSchema>
export type NextMatchQuery = z.infer<typeof nextMatchQuerySchema>
export type NextMatch = z.infer<typeof nextMatchSchema>
export type TiebreakRequest = z.infer<typeof tiebreakRequestSchema>
export type QueueTeamRequest = z.infer<typeof queueTeamRequestSchema>
export type RotationRequest = z.infer<typeof rotationRequestSchema>
export type FormTeamRequest = z.infer<typeof formTeamRequestSchema>
export type WrongLeavingCountError = z.infer<
  typeof wrongLeavingCountErrorSchema
>

function playersSchema(required: string) {
  return (
    z
      .array(z.unknown(), required)
      .min(1, required)
      // Before the items, so that a huge list does not answer with an error per item.
      .max(MAX_EXCHANGED, TOO_MANY_PLAYERS)
      .pipe(z.array(playerIdSchema).superRefine(rejectRepeated))
  )
}

function rejectRepeated(
  playerIds: readonly string[],
  context: z.RefinementCtx
): void {
  playerIds.forEach((id, index) => {
    if (playerIds.indexOf(id) < index) {
      context.addIssue({
        code: "custom",
        path: [index],
        message: PLAYER_REPEATED,
      })
    }
  })
}
