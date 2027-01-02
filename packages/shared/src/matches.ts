import { z } from "zod"
import { playerIdentitySchema, teamIdentitySchema } from "./attendance.ts"
import { GROUP_SETTINGS_RANGES } from "./group-settings.ts"
import { matchEventSchema, scoreSchema } from "./match-events.ts"
import {
  PAUSE_INVALID,
  PLAYED_SECOND_INVALID,
  secondsSchema,
} from "./played-seconds.ts"

const TEAM_INVALID = "Time inválido."
/** What each field of the clock says when it is refused, by the schema or by the server. */
export const CLOCK_FIELD_TEXTS = {
  clientEventId: PAUSE_INVALID,
  playedS: PLAYED_SECOND_INVALID,
  pausedForS: "Tempo de pausa inválido.",
} as const

export const matchStatusSchema = z.enum([
  "in_progress",
  "awaiting_tiebreak",
  "finished",
])

export const matchRoleSchema = z.enum(["outfield", "goalkeeper"])

const matchNumberSchema = z.int().min(1)

/** A match in the list of its session, which has the teams. */
export const sessionMatchSchema = z.object({
  id: z.uuid(),
  /** From 1, in the order of the session. */
  number: matchNumberSchema,
  status: matchStatusSchema,
  teamAId: z.uuid(),
  teamBId: z.uuid(),
  /** Who was chosen to stay after a draw. */
  advancingTeamId: z.uuid().nullable(),
  score: scoreSchema,
})

const matchTeamSchema = teamIdentitySchema.extend({
  /** Who is on the field, or was when the match ended, with the goalkeeper first. */
  players: z.array(playerIdentitySchema.extend({ role: matchRoleSchema })),
})

/** One stay on the field: who left and came back has two, and so has who went to the goal. */
export const matchParticipationSchema = z.object({
  playerId: z.uuid(),
  /** Of a goalkeeper, the team of the goal. */
  teamId: z.uuid(),
  role: matchRoleSchema,
  /** In seconds of played time, as when the player left. */
  enteredAtS: z.int().min(0),
  /** `null` while on the field. */
  leftAtS: z.int().min(0).nullable(),
})

export const matchPauseSchema = z.object({
  /** Any device resumes the match with the id of the open pause. */
  clientEventId: z.uuid(),
  pausedAt: z.iso.datetime(),
  /** `null` while the match is paused. */
  resumedAt: z.iso.datetime().nullable(),
})

export const matchSchema = z.object({
  id: z.uuid(),
  number: matchNumberSchema,
  status: matchStatusSchema,
  /** Team A plays on side `a`. */
  teams: z.object({ a: matchTeamSchema, b: matchTeamSchema }),
  /** Also of who already left, in the order they entered. */
  participations: z.array(matchParticipationSchema),
  /** Everyone that `participations` and `events` cite, on the field or not. */
  people: z.array(playerIdentitySchema),
  /** Of the teams that wait: they do not go to another goal. */
  reservedGoalkeeperIds: z.array(z.uuid()),
  startedAt: z.iso.datetime(),
  /** `null` while the match is played. */
  endedAt: z.iso.datetime().nullable(),
  /**
   * Who ended it, by the name shown in the group. `null` while the match is
   * played, or when nobody knows any more.
   */
  endedBy: z.object({ name: z.string().min(1), isMe: z.boolean() }).nullable(),
  pauses: z.array(matchPauseSchema),
  /** In the order that the server recorded them, without the voided ones. */
  events: z.array(matchEventSchema),
  /** What the match no longer counts, so that a device does not show again one that it still has to send. */
  voidedEventIds: z.array(z.uuid()),
  /** The last event of who asked, while that person can undo it. */
  undoableEventId: z.uuid().nullable(),
  /** Always the sum of `events`. */
  score: scoreSchema,
  /** Of a short match, or of the whole game when it is the only one. */
  durationMin: z
    .int()
    .min(GROUP_SETTINGS_RANGES.matchDurationMin.min)
    .max(GROUP_SETTINGS_RANGES.sessionDurationMin.max),
  advancingTeamId: sessionMatchSchema.shape.advancingTeamId,
  /** In the tiebreak, whether `cancel` goes back to the match instead of choosing who stays. */
  canReopen: z.boolean(),
  serverNow: z.iso.datetime(),
  /** The end of the last finished match of the session, which may be this one. */
  lastFinishedAt: z.iso.datetime().nullable(),
})

// One spelling per id, so that a repeated one is found.
const teamIdSchema = z.uuid(TEAM_INVALID).toLowerCase()

export const startMatchRequestSchema = z.object({
  teamAId: teamIdSchema,
  teamBId: teamIdSchema,
})

export const pauseRequestSchema = z.object({
  /** The played time on the device when it was paused. */
  playedS: secondsSchema(CLOCK_FIELD_TEXTS.playedS),
  clientEventId: z.uuid(CLOCK_FIELD_TEXTS.clientEventId).toLowerCase(),
})

export const resumeRequestSchema = pauseRequestSchema.extend({
  /** How long the pause took on the device. */
  pausedForS: secondsSchema(CLOCK_FIELD_TEXTS.pausedForS),
})

export type MatchStatus = z.infer<typeof matchStatusSchema>
export type MatchRole = z.infer<typeof matchRoleSchema>
export type SessionMatch = z.infer<typeof sessionMatchSchema>
export type MatchTeam = z.infer<typeof matchTeamSchema>
export type MatchParticipation = z.infer<typeof matchParticipationSchema>
export type MatchPause = z.infer<typeof matchPauseSchema>
export type Match = z.infer<typeof matchSchema>
export type StartMatchRequest = z.infer<typeof startMatchRequestSchema>
export type PauseRequest = z.infer<typeof pauseRequestSchema>
export type ResumeRequest = z.infer<typeof resumeRequestSchema>
