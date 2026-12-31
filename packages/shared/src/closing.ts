import { z } from "zod"
import { playerIdentitySchema } from "./attendance.ts"

const countSchema = z.int().min(0)

export const teamStandingSchema = z.object({
  teamId: z.uuid(),
  /** Tied teams share it, and the next one skips: 1, 1, 3. */
  position: z.int().min(1),
  points: countSchema,
  matches: countSchema,
  wins: countSchema,
  draws: countSchema,
  losses: countSchema,
  goalsFor: countSchema,
  goalsAgainst: countSchema,
  goalDifference: z.int(),
})

export const playerEloChangeSchema = playerIdentitySchema.extend({
  /** At the start of the session. */
  before: z.int(),
  after: z.int(),
  /** `after` minus `before`. */
  delta: z.int(),
})

const rankingSchema = z.object({
  /** Best first. */
  standings: z.array(teamStandingSchema),
  /** The ids of the teams: more than one when there are co-champions. */
  champions: z.array(z.uuid()).min(1),
})

export const closingPreviewSchema = rankingSchema.extend({
  /** Who played and is not rated yet, by name. Only for the owner and the admins. */
  unratedPlayers: z.array(playerIdentitySchema).optional(),
})

export const sessionResultSchema = rankingSchema.extend({
  /** Only of who has matches that count for it, by name. */
  elo: z.array(playerEloChangeSchema),
  closedAt: z.iso.datetime(),
})

export type TeamStanding = z.infer<typeof teamStandingSchema>
export type PlayerEloChange = z.infer<typeof playerEloChangeSchema>
export type ClosingPreview = z.infer<typeof closingPreviewSchema>
export type SessionResult = z.infer<typeof sessionResultSchema>
