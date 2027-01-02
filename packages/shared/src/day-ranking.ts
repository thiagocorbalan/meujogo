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
})

export type DayScorer = z.infer<typeof dayScorerSchema>
export type DayAssister = z.infer<typeof dayAssisterSchema>
export type DayPenalties = z.infer<typeof dayPenaltiesSchema>
export type DayOwnGoals = z.infer<typeof dayOwnGoalsSchema>
export type ChampionTeam = z.infer<typeof championTeamSchema>
export type DayRanking = z.infer<typeof dayRankingSchema>
