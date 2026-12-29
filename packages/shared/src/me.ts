import { z } from "zod"
import { MAX_PLAYER_NAME } from "./players.ts"
import { limitedRequiredText } from "./visible-text.ts"

const NAME_REQUIRED = "Escreva como te chamam."
const NAME_TOO_LONG = `O nome tem no máximo ${String(MAX_PLAYER_NAME)} caracteres.`

export const meSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).nullable(),
  email: z.email(),
  image: z.url().nullable(),
  platformRole: z.enum(["user", "superadmin"]),
  twoFactorEnabled: z.boolean(),
})

export const updateMeRequestSchema = z.object({
  name: limitedRequiredText(MAX_PLAYER_NAME, {
    invalid: NAME_REQUIRED,
    tooLong: NAME_TOO_LONG,
  }),
})

export type Me = z.infer<typeof meSchema>
export type UpdateMeRequest = z.infer<typeof updateMeRequestSchema>
