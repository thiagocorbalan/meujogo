import { z } from "zod"
import { playerIdentitySchema } from "./attendance.ts"
import { MAX_DRAW_TEAMS } from "./draw.ts"

const STANDINGS_INVALID = "Classificação inválida."

const integerSchema = z.int(STANDINGS_INVALID)
const countSchema = integerSchema.min(0, STANDINGS_INVALID)

export const teamStandingSchema = z.object(
  {
    teamId: z.uuid(STANDINGS_INVALID),
    /** Tied teams share it, and the next one skips: 1, 1, 3. */
    position: integerSchema.min(1, STANDINGS_INVALID),
    points: countSchema,
    matches: countSchema,
    wins: countSchema,
    draws: countSchema,
    losses: countSchema,
    goalsFor: countSchema,
    goalsAgainst: countSchema,
    goalDifference: integerSchema,
  },
  STANDINGS_INVALID
)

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

export const closeSessionRequestSchema = z.object({
  /** As the preview showed them. They are only compared, never saved. */
  standings: z
    .array(z.unknown(), STANDINGS_INVALID)
    // Before the items, so that a huge list does not answer with an error per item.
    .max(MAX_DRAW_TEAMS, STANDINGS_INVALID)
    .pipe(z.array(teamStandingSchema)),
})

export const sessionResultSchema = rankingSchema.extend({
  /** Only of who has matches that count for it, by name. */
  elo: z.array(playerEloChangeSchema),
  closedAt: z.iso.datetime(),
})

export type TeamStanding = z.infer<typeof teamStandingSchema>
export type PlayerEloChange = z.infer<typeof playerEloChangeSchema>
export type ClosingPreview = z.infer<typeof closingPreviewSchema>
export type CloseSessionRequest = z.infer<typeof closeSessionRequestSchema>
export type SessionResult = z.infer<typeof sessionResultSchema>
