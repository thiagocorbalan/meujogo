import { z } from "zod"
import { playerIdentitySchema, teamIdentitySchema } from "./attendance.ts"
import { titleWinnerSchema } from "./day-ranking.ts"
import { seasonSchema } from "./seasons.ts"

const SEASON_INVALID = "Temporada inválida."

export const hallOfFameQuerySchema = z.object({
  /** Without it, the open one. */
  season: z.uuid(SEASON_INVALID).toLowerCase().optional(),
})

export const hallOfFameTeamSchema = z.object({
  team: teamIdentitySchema,
  /** Everyone who played for the team in at least one match, by name. */
  players: z.array(playerIdentitySchema),
})

export const hallOfFameSessionSchema = z.object({
  id: z.uuid(),
  startsAt: z.iso.datetime(),
  /** More than one team when there are co-champions. */
  champions: z.array(hallOfFameTeamSchema).min(1),
  /** Only opens with the login of a member. `null` without a photo. */
  championPhotoUrl: z.url().nullable(),
})

export const hallOfFameSchema = z.object({
  season: seasonSchema,
  /** By name, maybe none. `null` while the season is open. */
  seasonChampions: z.array(titleWinnerSchema).nullable(),
  /** The closed ones, from the newest to the oldest. */
  sessions: z.array(hallOfFameSessionSchema),
})

export type HallOfFameQuery = z.infer<typeof hallOfFameQuerySchema>
export type HallOfFameTeam = z.infer<typeof hallOfFameTeamSchema>
export type HallOfFameSession = z.infer<typeof hallOfFameSessionSchema>
export type HallOfFame = z.infer<typeof hallOfFameSchema>
