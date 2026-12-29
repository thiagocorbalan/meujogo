import { z } from "zod"
import { apiErrorSchema } from "./api-error.ts"
import { createGroupRequestSchema } from "./create-group.ts"
import { accentColorSchema } from "./groups.ts"

/** The longest slug made from a name has 50, plus the suffix that makes it unique. */
export const MAX_GROUP_SLUG = 60

const SLUG_INVALID =
  "Use só letras minúsculas sem acento, números e um hífen entre as palavras."
const SLUG_TOO_LONG = `O endereço do grupo tem no máximo ${String(MAX_GROUP_SLUG)} caracteres.`
const COLOR_INVALID = "Escolha uma cor válida."
const CHANGE_REQUIRED = "Mude pelo menos um campo."

export const updateGroupIdentityRequestSchema = z
  .object({
    name: createGroupRequestSchema.shape.name,
    slug: z
      .string(SLUG_INVALID)
      .max(MAX_GROUP_SLUG, { error: SLUG_TOO_LONG, abort: true })
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, SLUG_INVALID),
    accentColor: z
      .string(COLOR_INVALID)
      .regex(/^#[0-9A-F]{6}$/i, COLOR_INVALID)
      .toUpperCase()
      .nullable(),
  })
  .partial()
  .refine(
    (changes) => Object.values(changes).some((value) => value !== undefined),
    CHANGE_REQUIRED
  )

export const groupEmblemSchema = z.object({ emblemUrl: z.url() })

/** The answer to an accent color that fades on one of the backgrounds of the app. */
export const lowContrastErrorSchema = apiErrorSchema.extend({
  code: z.literal("low_contrast"),
  details: z.object({
    fields: z.object({ accentColor: z.array(z.string()) }),
    background: z.enum(["light", "dark"]),
    suggestedColor: accentColorSchema,
  }),
})

export type UpdateGroupIdentityRequest = z.infer<
  typeof updateGroupIdentityRequestSchema
>
export type GroupEmblem = z.infer<typeof groupEmblemSchema>
export type LowContrastError = z.infer<typeof lowContrastErrorSchema>
