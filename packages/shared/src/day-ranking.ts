import { z } from "zod"
import { playerIdentitySchema } from "./attendance.ts"

const countSchema = z.int().min(0)
const atLeastOneSchema = z.int().min(1)

const rankedPlayerSchema = z.object({
  player: playerIdentitySchema,
  /** Tied players share it, and the next one skips: 1, 1, 3. */
  position: atLeastOneSchema,
  matches: atLeastOneSchema,
  wins: countSchema,
})

export const dayScorerSchema = rankedPlayerSchema.extend({
  /** With the penalties and without the own goals. */
  goals: atLeastOneSchema,
  penaltyGoals: countSchema,
})

export const dayAssisterSchema = rankedPlayerSchema.extend({
  assists: atLeastOneSchema,
})

export const dayPenaltiesSchema = z.object({
  player: playerIdentitySchema,
  taken: countSchema,
  scored: countSchema,
  /** As the goalkeeper. */
  saved: countSchema,
})

export const dayOwnGoalsSchema = z.object({
  player: playerIdentitySchema,
  ownGoals: atLeastOneSchema,
})

export const championTeamSchema = z.object({
  teamId: z.uuid(),
  /** Everyone who played for the team in at least one match, by name. */
  players: z.array(playerIdentitySchema),
})

/** In the order they are shown. */
export const dayTitleTypeSchema = z.enum([
  "night_champion",
  "top_scorer",
  "top_assister",
  "best_goalkeeper",
  "unbeaten",
  "rising_elo",
])

export const titleWinnerSchema = z.object({
  player: playerIdentitySchema,
  /**
   * The number on the plate, which may differ between who shares a title: the position of a
   * champion, the goals, the assists, the goals conceded, the nights in a row without a
   * defeat or the ELO gained.
   */
  value: countSchema,
})

export const dayTitleSchema = z.object({
  type: dayTitleTypeSchema,
  /** Everyone who shares it, by name. */
  winners: z.array(titleWinnerSchema).min(1),
})

/** Of a closed session. Each list has only who has something in it. */
export const dayRankingSchema = z.object({
  /** Best first, and the tied ones by name. */
  scorers: z.array(dayScorerSchema),
  /** Best first, and the tied ones by name. */
  assists: z.array(dayAssisterSchema),
  /** Who took or saved one, the most first. */
  penalties: z.array(dayPenaltiesSchema),
  /** The most first. */
  ownGoals: z.array(dayOwnGoalsSchema),
  /** More than one team when there are co-champions. */
  champions: z.array(championTeamSchema).min(1),
  /** In the order of the types. One that nobody won is not there. */
  titles: z.array(dayTitleSchema),
  /** Only opens with the login of a member. `null` without a photo. */
  championPhotoUrl: z.url().nullable(),
})

export const championPhotoSchema = z.object({ championPhotoUrl: z.url() })

export type DayScorer = z.infer<typeof dayScorerSchema>
export type DayAssister = z.infer<typeof dayAssisterSchema>
export type DayPenalties = z.infer<typeof dayPenaltiesSchema>
export type DayOwnGoals = z.infer<typeof dayOwnGoalsSchema>
export type ChampionTeam = z.infer<typeof championTeamSchema>
export type DayTitleType = z.infer<typeof dayTitleTypeSchema>
export type TitleWinner = z.infer<typeof titleWinnerSchema>
export type DayTitle = z.infer<typeof dayTitleSchema>
export type ChampionPhoto = z.infer<typeof championPhotoSchema>
export type DayRanking = z.infer<typeof dayRankingSchema>
