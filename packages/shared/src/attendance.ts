import { z } from "zod"
import { apiErrorSchema } from "./api-error.ts"
import { playerSchema } from "./players.ts"

const OPTION_REQUIRED = "Escolha uma das opções."
const PLAYER_INVALID = "Jogador inválido."
const TEAM_INVALID = "Time inválido."

export const attendanceStatusSchema = z.enum(
  ["confirmed", "queued", "injured", "declined"],
  OPTION_REQUIRED
)

export const myAnswerSchema = z.enum(
  ["going", "not_going", "injured", "recovered"],
  OPTION_REQUIRED
)

/** What every member sees of a player in a session. */
export const playerIdentitySchema = playerSchema.pick({
  id: true,
  name: true,
  nickname: true,
  avatarUrl: true,
  position: true,
  type: true,
  elo: true,
  isMe: true,
})

export const attendancePlayerSchema = playerIdentitySchema.extend({
  /** `null` while the player has not answered. */
  status: attendanceStatusSchema.nullable(),
  /** The place in the queue, from 1, and only of who is `queued`. */
  queuePosition: z.int().min(1).nullable(),
  teamId: z.uuid().nullable(),
  /** `false` for who left the group and keeps the place in the queue or in the team. */
  isActive: z.boolean(),
})

export const teamIdentitySchema = z.object({
  id: z.uuid(),
  name: z.string().min(1),
  colorName: z.string().min(1),
  colorHex: z.string().regex(/^#[0-9A-F]{6}$/),
})

export const attendanceCounterSchema = z.object({
  /** Includes the goalkeepers when the session has no goalkeeper strategy. */
  outfieldConfirmed: z.int().min(0),
  /** The teams of the draw or, before it, the ones that the confirmed fill. */
  teamCount: z.int().min(0),
  /** `null` after the draw, or when the confirmed already fill the maximum of teams. */
  missingForNextTeam: z.int().min(1).nullable(),
  /**
   * How many players a draw needs beyond the ones it would divide now, who
   * after the draw include the queue. 0 when there are enough.
   */
  missingForDraw: z.int().min(0),
  goalkeepersConfirmed: z.int().min(0),
  /** `null` when there is no limit. */
  goalkeeperLimit: z.int().min(1).nullable(),
})

/** A team that takes one more player now. */
export const openSpotSchema = z.object({
  team: teamIdentitySchema,
  /** The first of the queue, or `null` when nobody waits. */
  suggestedPlayerId: z.uuid().nullable(),
})

export const myAttendanceSchema = z.object({
  playerId: z.uuid(),
  /** The answers that would change something now. A full goal does not hide `going`. */
  answers: z.array(myAnswerSchema),
  /** Until when, included, who is `declined` changes to `going` alone. */
  answerDeadline: z.iso.datetime(),
})

export const attendanceResponseSchema = z.object({
  players: z.array(attendancePlayerSchema),
  counter: attendanceCounterSchema,
  openSpots: z.array(openSpotSchema),
  /** `null` when the reader has no player in the group. */
  me: myAttendanceSchema.nullable(),
  serverNow: z.iso.datetime(),
})

export const myAnswerRequestSchema = z.object({ answer: myAnswerSchema })

export const setAttendanceRequestSchema = z.object({
  status: attendanceStatusSchema,
})

export const promoteRequestSchema = z.object({
  playerId: z.uuid(PLAYER_INVALID).toLowerCase(),
  teamId: z.uuid(TEAM_INVALID).toLowerCase(),
})

export const goalkeeperLimitReachedErrorSchema = apiErrorSchema.extend({
  code: z.literal("goalkeeper_limit_reached"),
  details: z.object({ limit: z.int().min(1) }),
})

export type AttendanceStatus = z.infer<typeof attendanceStatusSchema>
export type MyAnswer = z.infer<typeof myAnswerSchema>
export type PlayerIdentity = z.infer<typeof playerIdentitySchema>
export type AttendancePlayer = z.infer<typeof attendancePlayerSchema>
export type AttendanceCounter = z.infer<typeof attendanceCounterSchema>
export type TeamIdentity = z.infer<typeof teamIdentitySchema>
export type OpenSpot = z.infer<typeof openSpotSchema>
export type MyAttendance = z.infer<typeof myAttendanceSchema>
export type AttendanceResponse = z.infer<typeof attendanceResponseSchema>
export type MyAnswerRequest = z.infer<typeof myAnswerRequestSchema>
export type SetAttendanceRequest = z.infer<typeof setAttendanceRequestSchema>
export type PromoteRequest = z.infer<typeof promoteRequestSchema>
export type GoalkeeperLimitReachedError = z.infer<
  typeof goalkeeperLimitReachedErrorSchema
>
