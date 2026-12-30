import { z } from "zod"
import { apiErrorSchema } from "./api-error.ts"
import { playerIdentitySchema, teamIdentitySchema } from "./attendance.ts"
import { GROUP_SETTINGS_RANGES } from "./group-settings.ts"
import { drawModeSchema } from "./groups.ts"

export const MAX_DRAW_TEAMS = GROUP_SETTINGS_RANGES.maxTeams.max
const MIN_DRAW_TEAMS = GROUP_SETTINGS_RANGES.maxTeams.min
export const MAX_DRAW_TEAM_PLAYERS = 40
export const MAX_DRAW_QUEUE = 200
const MAX_ATTENDANCE_VERSION = 100

const OPTION_REQUIRED = "Escolha uma das opções."
const TEAMS_INVALID = "Times inválidos."
const TOO_FEW_TEAMS = `São no mínimo ${String(MIN_DRAW_TEAMS)} times.`
const TOO_MANY_TEAMS = `São no máximo ${String(MAX_DRAW_TEAMS)} times.`
const TOO_MANY_PLAYERS = `São no máximo ${String(MAX_DRAW_TEAM_PLAYERS)} jogadores por time.`
const QUEUE_INVALID = "Fila inválida."
const TOO_MANY_QUEUED = `São no máximo ${String(MAX_DRAW_QUEUE)} jogadores na fila.`
const PLAYER_INVALID = "Jogador inválido."
const PLAYER_REPEATED = "Este jogador está repetido."
const KEEP_INVALID = "Diga se é para manter os times."
const VERSION_INVALID = "Sorteia de novo."

const teamsSchema = z
  .array(z.unknown(), TEAMS_INVALID)
  // Before the items, so that a huge list does not answer with an error per item.
  .max(MAX_DRAW_TEAMS, TOO_MANY_TEAMS)
  .pipe(
    z.array(
      playerIdsSchema(MAX_DRAW_TEAM_PLAYERS, {
        invalid: TEAMS_INVALID,
        tooMany: TOO_MANY_PLAYERS,
      })
    )
  )

const queueSchema = playerIdsSchema(MAX_DRAW_QUEUE, {
  invalid: QUEUE_INVALID,
  tooMany: TOO_MANY_QUEUED,
})

const attendanceVersionSchema = z
  .string(VERSION_INVALID)
  .min(1, VERSION_INVALID)
  .max(MAX_ATTENDANCE_VERSION, VERSION_INVALID)

export const drawPreviewRequestSchema = z
  .object({
    mode: z.enum(drawModeSchema.enum, OPTION_REQUIRED),
    /** The teams on the screen: the division to avoid or, with `keepTeams`, to summarize. */
    teams: teamsSchema.default([]),
    /** Counts only with `keepTeams`, which needs everyone who can be drawn in a team or here. */
    queue: queueSchema.default([]),
    /** Draws nothing: answers the summary of the teams as they came. */
    keepTeams: z.boolean(KEEP_INVALID).default(false),
    /**
     * The one of the screen. Counts only with `keepTeams`, which refuses an old
     * one. Absent when the screen opens with the saved teams.
     */
    attendanceVersion: attendanceVersionSchema.optional(),
  })
  .superRefine(rejectRepeatedPlayers)

export const saveDrawRequestSchema = z
  .object({
    teams: teamsSchema.refine(
      (teams) => teams.length >= MIN_DRAW_TEAMS,
      TOO_FEW_TEAMS
    ),
    /** In order. */
    queue: queueSchema,
    /** The one of the preview. */
    attendanceVersion: attendanceVersionSchema,
  })
  .superRefine(rejectRepeatedPlayers)

export const teamSummarySchema = z.object({
  averageElo: z.number(),
  /** The sum of the goals per match of its players. */
  goalsPerMatch: z.number().min(0),
  /** Only the owner and the admins receive it: for the others the field does not exist. */
  attributes: z
    .object({
      positions: z.object({
        defense: z.int().min(0),
        midfield: z.int().min(0),
        attack: z.int().min(0),
      }),
      skill: z.int().min(0),
      pace: z.int().min(0),
    })
    .optional(),
})

export const drawPreviewTeamSchema = teamIdentitySchema
  .omit({ id: true })
  .extend({
    players: z.array(playerIdentitySchema),
    summary: teamSummarySchema,
  })

/** Why the teams cannot be saved, with the numbers that the text needs. */
export const saveRefusalSchema = z.discriminatedUnion("code", [
  z.object({
    code: z.literal("not_enough_players"),
    missingPlayers: z.int().min(1),
  }),
  /** Each team needs exactly these. */
  z.object({
    code: z.literal("team_size"),
    playersPerTeam: z.int().min(1),
  }),
  /** Each team needs at least these, and the teams are at most 1 apart. */
  z.object({
    code: z.literal("distributed_team_size"),
    minPlayersPerTeam: z.int().min(1),
  }),
  /** Too few people to fill the saved teams: the sizes stay, in any order. */
  z.object({
    code: z.literal("saved_team_sizes"),
    /** From the smallest. */
    sizes: z.array(z.int().min(0)),
  }),
  /** Nobody of a team can wait: the queue holds at most these. */
  z.object({ code: z.literal("queue_grew"), maxQueued: z.int().min(0) }),
  z.object({ code: z.literal("goalkeeper_in_team") }),
  /** Only of a request that did not come from the screen. */
  z.object({ code: z.literal("invalid_teams") }),
])

export const drawPreviewResponseSchema = z.object({
  teams: z.array(drawPreviewTeamSchema),
  /** In order. */
  queue: z.array(playerIdentitySchema),
  /** No other balanced division is possible, so the teams are the same again. */
  repeated: z.boolean(),
  /** Why saving these teams, with this version, would be refused now, or `null`. */
  saveRefusal: saveRefusalSchema.nullable(),
  /** Goes back with the teams when they are saved. */
  attendanceVersion: z.string().min(1).max(MAX_ATTENDANCE_VERSION),
})

export const notEnoughPlayersErrorSchema = apiErrorSchema.extend({
  code: z.literal("not_enough_players"),
  details: z.object({ missingPlayers: z.int().min(1) }),
})

export type DrawPreviewRequest = z.infer<typeof drawPreviewRequestSchema>
export type SaveDrawRequest = z.infer<typeof saveDrawRequestSchema>
export type TeamSummary = z.infer<typeof teamSummarySchema>
export type DrawPreviewTeam = z.infer<typeof drawPreviewTeamSchema>
export type DrawPreviewResponse = z.infer<typeof drawPreviewResponseSchema>
export type SaveRefusal = z.infer<typeof saveRefusalSchema>
export type NotEnoughPlayersError = z.infer<typeof notEnoughPlayersErrorSchema>

function playerIdsSchema(
  max: number,
  { invalid, tooMany }: { invalid: string; tooMany: string }
) {
  return (
    z
      .array(z.unknown(), invalid)
      // Before the items, so that a huge list does not answer with an error per item.
      .max(max, tooMany)
      // One spelling per player, so that a repeated one is found.
      .pipe(z.array(z.uuid(PLAYER_INVALID).toLowerCase()))
  )
}

function rejectRepeatedPlayers(
  {
    teams,
    queue,
  }: {
    readonly teams: readonly (readonly string[])[]
    readonly queue: readonly string[]
  },
  context: z.RefinementCtx
): void {
  const seen = new Set<string>()
  const rejectSeen = (
    playerIds: readonly string[],
    path: readonly (string | number)[]
  ) => {
    playerIds.forEach((playerId, index) => {
      if (seen.has(playerId)) {
        context.addIssue({
          code: "custom",
          path: [...path, index],
          message: PLAYER_REPEATED,
        })
      }
      seen.add(playerId)
    })
  }
  teams.forEach((team, index) => rejectSeen(team, ["teams", index]))
  rejectSeen(queue, ["queue"])
}
