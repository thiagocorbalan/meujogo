import { z } from "zod"
import {
  isBlank,
  limitedLine,
  limitedNullableText,
  limitedRequiredText,
} from "./visible-text.ts"

export const MAX_PLAYER_NAME = 60
export const MAX_NICKNAME = 30
// Keeps the batch insert within a single statement.
export const MAX_BATCH_NAMES = 200

const OPTION_REQUIRED = "Escolha uma das opções."
const PLAYER_NAME_REQUIRED = "Dá um nome para o jogador."
const PLAYER_NAME_TOO_LONG = `O nome tem no máximo ${String(MAX_PLAYER_NAME)} caracteres.`
const NICKNAME_REQUIRED = "Escreva o apelido."
const NICKNAME_TOO_LONG = `O apelido tem no máximo ${String(MAX_NICKNAME)} caracteres.`
const NAMES_REQUIRED = "Coloque pelo menos um nome."
const TOO_MANY_NAMES = `São no máximo ${String(MAX_BATCH_NAMES)} nomes por vez.`
const CHANGE_REQUIRED = "Mude pelo menos um campo."

export const playerPositionSchema = z.enum(
  ["outfield", "goalkeeper"],
  OPTION_REQUIRED
)
export const playerTypeSchema = z.enum(["regular", "guest"], OPTION_REQUIRED)
export const playerStatusSchema = z.enum(
  ["active", "injured", "inactive"],
  OPTION_REQUIRED
)
export const playerSkillSchema = z.enum(
  ["low", "medium", "high"],
  OPTION_REQUIRED
)
export const playerFieldPositionSchema = z.enum(
  ["defense", "midfield", "attack"],
  OPTION_REQUIRED
)
export const playerPaceSchema = z.enum(
  ["slow", "medium", "fast"],
  OPTION_REQUIRED
)

const PLAYER_NAME_MESSAGES = {
  invalid: PLAYER_NAME_REQUIRED,
  tooLong: PLAYER_NAME_TOO_LONG,
}

const playerNameSchema = limitedRequiredText(
  MAX_PLAYER_NAME,
  PLAYER_NAME_MESSAGES
)
const batchLineSchema = limitedLine(MAX_PLAYER_NAME, PLAYER_NAME_MESSAGES)
const nicknameSchema = limitedNullableText(MAX_NICKNAME, {
  invalid: NICKNAME_REQUIRED,
  tooLong: NICKNAME_TOO_LONG,
})

export const createPlayerRequestSchema = z.object({
  name: playerNameSchema,
  nickname: nicknameSchema.optional(),
  position: playerPositionSchema.optional(),
  type: playerTypeSchema.optional(),
  skill: playerSkillSchema.optional(),
  fieldPosition: playerFieldPositionSchema.optional(),
  pace: playerPaceSchema.optional(),
})

export const createPlayersBatchRequestSchema = z.object({
  names: z
    .array(z.unknown(), NAMES_REQUIRED)
    // Before the lines, so that a huge list does not answer with an error per line.
    .refine(fitsInBatch, { error: TOO_MANY_NAMES, abort: true })
    .pipe(
      z
        .array(batchLineSchema)
        // After the lines, so that an error keeps the position of its line.
        .overwrite((lines) => lines.filter((line) => line !== ""))
        .min(1, NAMES_REQUIRED)
    ),
})

export const updatePlayerRequestSchema = createPlayerRequestSchema
  .partial()
  .refine(
    (changes) => Object.values(changes).some((value) => value !== undefined),
    CHANGE_REQUIRED
  )

export const updateMyPlayerRequestSchema = z.object({
  nickname: nicknameSchema,
})

export const listPlayersQuerySchema = z.object({
  status: playerStatusSchema.optional(),
})

export const playerSchema = z.object({
  id: z.uuid(),
  name: z.string().min(1),
  nickname: z.string().min(1).nullable(),
  position: playerPositionSchema,
  type: playerTypeSchema,
  status: playerStatusSchema,
  elo: z.int(),
  avatarUrl: z.url().nullable(),
  hasAccount: z.boolean(),
  isMe: z.boolean(),
})

export const playerWithAttributesSchema = playerSchema.extend({
  skill: playerSkillSchema,
  fieldPosition: playerFieldPositionSchema,
  pace: playerPaceSchema,
  attributesRatedAt: z.iso.datetime().nullable(),
})

export const playerListSchema = z.object({ players: z.array(playerSchema) })

export const playerWithAttributesListSchema = z.object({
  players: z.array(playerWithAttributesSchema),
})

export const playerPhotoSchema = z.object({ avatarUrl: z.url() })

export type PlayerPosition = z.infer<typeof playerPositionSchema>
export type PlayerType = z.infer<typeof playerTypeSchema>
export type PlayerStatus = z.infer<typeof playerStatusSchema>
export type PlayerSkill = z.infer<typeof playerSkillSchema>
export type PlayerFieldPosition = z.infer<typeof playerFieldPositionSchema>
export type PlayerPace = z.infer<typeof playerPaceSchema>
export type CreatePlayerRequest = z.infer<typeof createPlayerRequestSchema>
export type CreatePlayersBatchRequest = z.infer<
  typeof createPlayersBatchRequestSchema
>
export type UpdatePlayerRequest = z.infer<typeof updatePlayerRequestSchema>
export type UpdateMyPlayerRequest = z.infer<typeof updateMyPlayerRequestSchema>
export type ListPlayersQuery = z.infer<typeof listPlayersQuerySchema>
export type Player = z.infer<typeof playerSchema>
export type PlayerWithAttributes = z.infer<typeof playerWithAttributesSchema>
export type PlayerList = z.infer<typeof playerListSchema>
export type PlayerWithAttributesList = z.infer<
  typeof playerWithAttributesListSchema
>
export type PlayerPhoto = z.infer<typeof playerPhotoSchema>

function fitsInBatch(lines: readonly unknown[]): boolean {
  const filled = lines.filter(
    (line) => typeof line !== "string" || !isBlank(line)
  )
  return filled.length <= MAX_BATCH_NAMES
}
