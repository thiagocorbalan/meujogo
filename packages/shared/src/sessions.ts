import { z } from "zod"
import { apiErrorSchema } from "./api-error.ts"
import { playerIdentitySchema, teamIdentitySchema } from "./attendance.ts"
import { sessionResultSchema } from "./closing.ts"
import { editableGroupSettingsSchema } from "./group-settings.ts"
import { sessionMatchSchema } from "./matches.ts"
import { matchFormatSchema, setupSchema } from "./setup.ts"
import { venueSchema } from "./venues.ts"

const DATE_INVALID = "Escolha um dia e uma hora válidos."
const VENUE_INVALID = "Escolha uma das quadras ativas do grupo."
const CONFIRMATION_INVALID = "Confirme com sim ou não."

// Beyond these years a typo is certain, and Postgres and `Date` stop agreeing.
const EARLIEST_START = Date.UTC(2000, 0)
const LATEST_START = Date.UTC(2100, 0)

export const gameSessionStatusSchema = z.enum([
  "preparing",
  "drawn",
  "in_progress",
  "closed",
  "canceled",
  "voided",
])

/** What a session copies from the group when it is created. */
export const sessionConfigSchema = editableGroupSettingsSchema.pick({
  fieldPlayersPerTeam: true,
  maxTeams: true,
  sessionDurationMin: true,
  matchDurationMin: true,
  changeoverEnabled: true,
  changeoverMin: true,
  goalkeeperMode: true,
  rotationMode: true,
  leftoverPolicy: true,
  assistsEnabled: true,
  drawMode: true,
  eloKFactor: true,
})

const plannedMatchesSchema = z.int().min(1)

export const sessionTeamSchema = teamIdentitySchema.extend({
  /** From 1, in the order of the session. */
  position: z.int().min(1),
  /** Who is in the team now. */
  players: z.array(playerIdentitySchema),
})

export const sessionSchema = z.object({
  id: z.uuid(),
  startsAt: z.iso.datetime(),
  status: gameSessionStatusSchema,
  matchFormat: matchFormatSchema,
  plannedMatches: plannedMatchesSchema,
  venue: venueSchema.pick({
    id: true,
    name: true,
    address: true,
    mapsUrl: true,
  }),
  config: sessionConfigSchema,
  /** Empty before the draw. */
  teams: z.array(sessionTeamSchema),
  /** In order. */
  queue: z.array(playerIdentitySchema),
  /** The setup of the first match, only while the session is `drawn`. */
  setup: setupSchema.nullable(),
  /** In order. */
  matches: z.array(sessionMatchSchema),
  /**
   * Since when the next match is awaited, by the clock of the server. Only in
   * progress, between two matches, and with the changeover on.
   */
  changeover: z
    .object({
      lastFinishedAt: z.iso.datetime(),
      serverNow: z.iso.datetime(),
    })
    .nullable(),
  /** Only while the session is `closed`. */
  result: sessionResultSchema.nullable(),
})

export const createSessionRequestSchema = z.object({
  startsAt: z.iso
    .datetime({ offset: true, error: DATE_INVALID, abort: true })
    .refine(isPlausibleStart, DATE_INVALID),
  venueId: z.uuid(VENUE_INVALID).toLowerCase(),
  /** The answer to `session_same_day`. */
  confirmSameDay: z.boolean(CONFIRMATION_INVALID).default(false),
})

export const currentSessionResponseSchema = z.object({
  /** The one in progress or, without it, the closest one that is still to start. */
  session: sessionSchema.nullable(),
  /** `null` before the first session of the group. */
  suggestedStartsAt: z.iso.datetime().nullable(),
  /** What a session created now would have. */
  newSession: z.object({
    plannedMatches: plannedMatchesSchema,
    matchDurationMin: sessionConfigSchema.shape.matchDurationMin,
  }),
})

/** The answer to a second session on the day, with the start of the first one. */
export const sessionSameDayErrorSchema = apiErrorSchema.extend({
  code: z.literal("session_same_day"),
  details: z.object({ startsAt: z.iso.datetime() }),
})

export type GameSessionStatus = z.infer<typeof gameSessionStatusSchema>
export type SessionConfig = z.infer<typeof sessionConfigSchema>
export type SessionTeam = z.infer<typeof sessionTeamSchema>
export type Session = z.infer<typeof sessionSchema>
export type CreateSessionRequest = z.infer<typeof createSessionRequestSchema>
export type CurrentSessionResponse = z.infer<
  typeof currentSessionResponseSchema
>
export type SessionSameDayError = z.infer<typeof sessionSameDayErrorSchema>

function isPlausibleStart(startsAt: string): boolean {
  const start = Date.parse(startsAt)
  return start >= EARLIEST_START && start < LATEST_START
}
