import { z } from "zod"
import { apiErrorSchema } from "./api-error.ts"
import { playerIdentitySchema } from "./attendance.ts"
import { MAX_DRAW_TEAMS } from "./draw.ts"
import { vestColorInputSchema, vestSchema } from "./venues.ts"

/** One vest and at most one goalkeeper per team. */
export const MAX_SETUP_SLOTS = MAX_DRAW_TEAMS

const VESTS_INVALID = "Cores inválidas."
const TOO_MANY_VESTS = `São no máximo ${String(MAX_SETUP_SLOTS)} times.`
const TEAM_INVALID = "Time inválido."
const TEAM_REPEATED = "Este time está repetido."
const ADD_TO_VENUE_INVALID = "Diga se a cor vai para a quadra."
const GOALKEEPERS_INVALID = "Goleiros inválidos."
const TOO_MANY_GOALKEEPERS = `São no máximo ${String(MAX_SETUP_SLOTS)} goleiros.`
const SLOT_INVALID = "Escolha um lado ou um time."
const SLOT_TAKEN = "Este gol já tem goleiro."
const PLAYER_INVALID = "Jogador inválido."
const PLAYER_REPEATED = "Este jogador está repetido."
const MATCH_REQUIRED = "Escolha os times da 1ª partida."
const FORMAT_INVALID = "Escolha uma das opções."
const SAME_TEAM = "Escolha dois times diferentes."

/** Many short matches, or one that lasts the whole game. */
export const matchFormatSchema = z.enum(["short", "single"])

export const fieldSideSchema = z.enum(["a", "b"])

// One spelling per id, so that a repeated one is found.
const teamIdSchema = z.uuid(TEAM_INVALID).toLowerCase()
const playerIdSchema = z.uuid(PLAYER_INVALID).toLowerCase()

/** A side when the goalkeepers are fixed, a team when each team has its own. */
export const goalkeeperSlotSchema = z.union(
  [
    z.strictObject({ side: fieldSideSchema }),
    z.strictObject({ teamId: teamIdSchema }),
  ],
  SLOT_INVALID
)

const teamVestSchema = z.object(
  {
    teamId: teamIdSchema,
    ...vestColorInputSchema.shape,
    /** Also keeps the color as an extra of the venue, which only admins can do. */
    addToVenue: z.boolean(ADD_TO_VENUE_INVALID).default(false),
  },
  VESTS_INVALID
)

const goalkeeperRequestSchema = z.object(
  {
    slot: goalkeeperSlotSchema,
    playerId: playerIdSchema,
    /** Who takes the line when a field player goes to the goal. */
    replacementPlayerId: playerIdSchema.optional(),
  },
  GOALKEEPERS_INVALID
)

const firstMatchSchema = z.object(
  { teamAId: teamIdSchema, teamBId: teamIdSchema },
  MATCH_REQUIRED
)

export const saveSetupRequestSchema = z.object({
  /** Only of the teams that change color: the others keep the one they have. */
  vests: z
    .array(z.unknown(), VESTS_INVALID)
    // Before the items, so that a huge list does not answer with an error per item.
    .max(MAX_SETUP_SLOTS, TOO_MANY_VESTS)
    .pipe(z.array(teamVestSchema).superRefine(rejectRepeatedTeams))
    .default([]),
  /** Takes the place of the saved ones. A slot may be left without a goalkeeper. */
  goalkeepers: z
    .array(z.unknown(), GOALKEEPERS_INVALID)
    .max(MAX_SETUP_SLOTS, TOO_MANY_GOALKEEPERS)
    .pipe(
      z
        .array(goalkeeperRequestSchema)
        .superRefine(rejectRepeatedSlots)
        .superRefine(rejectRepeatedPlayers)
    ),
  firstMatch: firstMatchSchema.refine(
    ({ teamAId, teamBId }) => teamAId !== teamBId,
    { path: ["teamBId"], error: SAME_TEAM }
  ),
  /** `single` only with two teams. */
  matchFormat: z.enum(matchFormatSchema.enum, FORMAT_INVALID).default("short"),
})

/** Ids of who is in the teams and in the queue of the session. */
export const goalkeeperFallbacksSchema = z.object({
  /** Of the teams that wait: they go straight to the goal. */
  guestIds: z.array(z.uuid()),
  /** Who leaves the line for the goal, if one of `replacementIds` comes in. */
  fieldPlayerIds: z.array(z.uuid()),
  replacementIds: z.array(z.uuid()),
})

export const setupGoalkeeperSchema = z.object({
  slot: goalkeeperSlotSchema,
  player: playerIdentitySchema,
  /** Who takes the place in the line of a field player. */
  replacement: playerIdentitySchema.nullable(),
  /** A field player in the goal, for a single match. */
  isImprovised: z.boolean(),
})

export const missingGoalkeeperSchema = z.object({
  slot: goalkeeperSlotSchema,
  /** All empty for a team that waits, and before the first match is chosen. */
  fallbacks: goalkeeperFallbacksSchema,
})

export const setupSchema = z.object({
  /** The colors that the venue has now. */
  vestSet: z.array(vestSchema),
  /** Only the ones that still can be in the goal. */
  goalkeepers: z.array(setupGoalkeeperSchema),
  missingGoalkeepers: z.array(missingGoalkeeperSchema),
  /** Confirmed, and without a goal. */
  availableGoalkeepers: z.array(playerIdentitySchema),
  /** `null` until the setup is saved. Team A plays on side `a`. */
  firstMatch: firstMatchSchema.nullable(),
})

export const vestAlreadyTakenErrorSchema = apiErrorSchema.extend({
  code: z.literal("vest_already_taken"),
  details: z.object({ teamName: z.string().min(1) }),
})

export type MatchFormat = z.infer<typeof matchFormatSchema>
export type FieldSide = z.infer<typeof fieldSideSchema>
export type GoalkeeperSlot = z.infer<typeof goalkeeperSlotSchema>
export type SaveSetupRequest = z.infer<typeof saveSetupRequestSchema>
export type GoalkeeperFallbacks = z.infer<typeof goalkeeperFallbacksSchema>
export type SetupGoalkeeper = z.infer<typeof setupGoalkeeperSchema>
export type MissingGoalkeeper = z.infer<typeof missingGoalkeeperSchema>
export type Setup = z.infer<typeof setupSchema>
export type VestAlreadyTakenError = z.infer<typeof vestAlreadyTakenErrorSchema>

type GoalkeeperRequest = z.infer<typeof goalkeeperRequestSchema>

function rejectRepeatedTeams(
  vests: readonly { readonly teamId: string }[],
  context: z.RefinementCtx
): void {
  const seen = new Set<string>()
  vests.forEach(({ teamId }, index) => {
    if (seen.has(teamId)) reject(context, [index, "teamId"], TEAM_REPEATED)
    seen.add(teamId)
  })
}

function rejectRepeatedSlots(
  goalkeepers: readonly GoalkeeperRequest[],
  context: z.RefinementCtx
): void {
  const seen = new Set<string>()
  goalkeepers.forEach(({ slot }, index) => {
    const goal = "side" in slot ? slot.side : slot.teamId
    if (seen.has(goal)) reject(context, [index, "slot"], SLOT_TAKEN)
    seen.add(goal)
  })
}

function rejectRepeatedPlayers(
  goalkeepers: readonly GoalkeeperRequest[],
  context: z.RefinementCtx
): void {
  const seen = new Set<string>()
  goalkeepers.forEach((goalkeeper, index) => {
    for (const field of ["playerId", "replacementPlayerId"] as const) {
      const id = goalkeeper[field]
      if (id === undefined) continue
      if (seen.has(id)) reject(context, [index, field], PLAYER_REPEATED)
      seen.add(id)
    }
  })
}

function reject(
  context: z.RefinementCtx,
  path: (string | number)[],
  message: string
): void {
  context.addIssue({ code: "custom", path, message })
}
