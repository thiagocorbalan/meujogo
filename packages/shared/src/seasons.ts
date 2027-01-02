import { z } from "zod"
import { playerIdentitySchema } from "./attendance.ts"
import { seasonStatusSchema } from "./groups.ts"
import { limitedRequiredText } from "./visible-text.ts"

export const MAX_SEASON_NAME = 40

const OPTION_REQUIRED = "Escolha uma das opções."
const SEASON_NAME_REQUIRED = "Dá um nome para a temporada."
const SEASON_NAME_TOO_LONG = `O nome da temporada tem no máximo ${String(MAX_SEASON_NAME)} caracteres.`

const countSchema = z.int().min(0)

export const seasonSchema = z.object({
  id: z.uuid(),
  name: z.string().min(1),
  /** In São Paulo, as `endsOn`. */
  startsOn: z.iso.date(),
  /** `null` while it is open. */
  endsOn: z.iso.date().nullable(),
  status: seasonStatusSchema,
  closedSessions: countSchema,
})

export const seasonListSchema = z.object({
  /** The open one first, and then from the newest to the oldest. */
  seasons: z.array(seasonSchema),
})

export const seasonRankingQuerySchema = z.object({
  includeGuests: z
    .enum(["true", "false"], OPTION_REQUIRED)
    .default("false")
    .transform((value) => value === "true"),
})

export const seasonStandingSchema = z.object({
  /** Among who is in the list. Tied players share it, and the next one skips: 1, 1, 3. */
  position: z.int().min(1),
  player: playerIdentitySchema,
  points: countSchema,
  matches: z.int().min(1),
  wins: countSchema,
  draws: countSchema,
  losses: countSchema,
  /** From 0 to 1, of the points in dispute. */
  pointsRate: z.number().min(0).max(1),
  goals: countSchema,
})

export const seasonRankingSchema = z.object({
  /** Best first. */
  standings: z.array(seasonStandingSchema),
  /** The ids of the players, maybe none. `null` while the season is open. */
  champions: z.array(z.uuid()).nullable(),
})

export const seasonClosingBlockSchema = z.enum([
  "session_in_progress",
  "season_without_sessions",
])

export const seasonClosingPreviewSchema = z.object({
  /** More than one when they tie in everything. Empty when nobody competes. */
  champions: z.array(seasonStandingSchema),
  /** Empty without goals. */
  topScorers: z.array(
    z.object({ player: playerIdentitySchema, goals: z.int().min(1) })
  ),
  /** The closed ones. */
  sessions: countSchema,
  matches: countSchema,
  /** As in the scores, with the own goals. */
  goals: countSchema,
  /** The ones still to start, which go to the next season. */
  movingSessions: countSchema,
  suggestedName: z.string().min(1).max(MAX_SEASON_NAME),
  /** `null` when the season can be closed. */
  blockedBy: seasonClosingBlockSchema.nullable(),
})

export const closeSeasonRequestSchema = z.object({
  nextName: limitedRequiredText(MAX_SEASON_NAME, {
    invalid: SEASON_NAME_REQUIRED,
    tooLong: SEASON_NAME_TOO_LONG,
  }),
})

export type Season = z.infer<typeof seasonSchema>
export type SeasonList = z.infer<typeof seasonListSchema>
export type SeasonRankingQuery = z.infer<typeof seasonRankingQuerySchema>
export type SeasonStanding = z.infer<typeof seasonStandingSchema>
export type SeasonRanking = z.infer<typeof seasonRankingSchema>
export type SeasonClosingBlock = z.infer<typeof seasonClosingBlockSchema>
export type SeasonClosingPreview = z.infer<typeof seasonClosingPreviewSchema>
export type CloseSeasonRequest = z.infer<typeof closeSeasonRequestSchema>
