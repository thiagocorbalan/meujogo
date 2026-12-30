import { z } from "zod"
import { playerIdentitySchema, teamIdentitySchema } from "./attendance.ts"
import { editableGroupSettingsSchema } from "./group-settings.ts"

/** A day: far beyond any match, even one that somebody forgot to finish. */
export const MAX_PLAYED_SECONDS = 86_400

const TEAM_INVALID = "Time inválido."
const PAUSE_INVALID = "Pausa inválida."
const PLAYED_INVALID = "Tempo de jogo inválido."
const PAUSED_FOR_INVALID = "Tempo de pausa inválido."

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
})

const matchTeamSchema = teamIdentitySchema.extend({
  /** Who is on the field, or was when the match ended. */
  players: z.array(playerIdentitySchema.extend({ role: matchRoleSchema })),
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
  startedAt: z.iso.datetime(),
  /** `null` while the match is played. */
  endedAt: z.iso.datetime().nullable(),
  pauses: z.array(matchPauseSchema),
  durationMin: editableGroupSettingsSchema.shape.matchDurationMin,
  advancingTeamId: sessionMatchSchema.shape.advancingTeamId,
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
  playedS: secondsSchema(PLAYED_INVALID),
  clientEventId: z.uuid(PAUSE_INVALID).toLowerCase(),
})

export const resumeRequestSchema = pauseRequestSchema.extend({
  /** How long the pause took on the device. */
  pausedForS: secondsSchema(PAUSED_FOR_INVALID),
})

export type MatchStatus = z.infer<typeof matchStatusSchema>
export type MatchRole = z.infer<typeof matchRoleSchema>
export type SessionMatch = z.infer<typeof sessionMatchSchema>
export type MatchTeam = z.infer<typeof matchTeamSchema>
export type MatchPause = z.infer<typeof matchPauseSchema>
export type Match = z.infer<typeof matchSchema>
export type StartMatchRequest = z.infer<typeof startMatchRequestSchema>
export type PauseRequest = z.infer<typeof pauseRequestSchema>
export type ResumeRequest = z.infer<typeof resumeRequestSchema>

function secondsSchema(error: string) {
  return z.int(error).min(0, error).max(MAX_PLAYED_SECONDS, error)
}
