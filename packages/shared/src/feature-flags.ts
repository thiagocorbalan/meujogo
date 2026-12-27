import { z } from "zod"
import { limitedRequiredText } from "./visible-text.ts"

const MAX_FLAG_KEY = 60
const MAX_FLAG_DESCRIPTION = 500

const KEY_INVALID =
  "A chave usa letras minúsculas sem acento, números e _, e começa por letra."
const KEY_TOO_LONG = `A chave tem no máximo ${String(MAX_FLAG_KEY)} caracteres.`
const KEY_IS_PLAN_LIMIT = "Essa chave é de um limite do plano, não de uma flag."
const KEY_IS_FIXED = "A chave da flag não muda."
const DESCRIPTION_REQUIRED = "Escreva para que serve a flag."
const DESCRIPTION_TOO_LONG = `A descrição tem no máximo ${String(MAX_FLAG_DESCRIPTION)} caracteres.`
const ENABLED_REQUIRED = "Diga se a flag fica ligada."

const SNAKE_CASE = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/

/** The only flags that the code can ask about; one that is here cannot be removed. */
export const FEATURE_FLAG_KEYS = [] as const

export type FeatureFlagKey = (typeof FEATURE_FLAG_KEYS)[number]

/** They belong to the plan and hold numbers, so no flag can take their names. */
export const PLAN_LIMIT_KEYS: readonly string[] = [
  "show_ads",
  "history_months",
  "max_players",
  "max_groups_owned",
]

export const featureFlagKeySchema = z
  .string(KEY_INVALID)
  .max(MAX_FLAG_KEY, { error: KEY_TOO_LONG, abort: true })
  .regex(SNAKE_CASE, KEY_INVALID)

export const createFeatureFlagRequestSchema = z.object({
  key: featureFlagKeySchema.refine(
    (key) => !PLAN_LIMIT_KEYS.includes(key),
    KEY_IS_PLAN_LIMIT
  ),
  description: limitedRequiredText(MAX_FLAG_DESCRIPTION, {
    invalid: DESCRIPTION_REQUIRED,
    tooLong: DESCRIPTION_TOO_LONG,
  }),
})

export const updateFeatureFlagRequestSchema = z.object({
  enabledByDefault: z.boolean(ENABLED_REQUIRED),
  key: z.never(KEY_IS_FIXED).optional(),
})

export const setFeatureFlagOverrideRequestSchema = z.object({
  enabled: z.boolean(ENABLED_REQUIRED),
})

export const featureFlagOverrideSchema = z.object({
  group: z.object({ id: z.uuid(), name: z.string().min(1) }),
  enabled: z.boolean(),
  /** The id of the account; `null` when it is gone. */
  updatedBy: z.string().min(1).nullable(),
  updatedAt: z.iso.datetime(),
})

export const featureFlagSchema = z.object({
  key: z.string().min(1),
  description: z.string().min(1),
  enabledByDefault: z.boolean(),
  createdAt: z.iso.datetime(),
  overrides: z.array(featureFlagOverrideSchema),
})

export const featureFlagListSchema = z.object({
  flags: z.array(featureFlagSchema),
})

export type CreateFeatureFlagRequest = z.infer<
  typeof createFeatureFlagRequestSchema
>
export type UpdateFeatureFlagRequest = z.infer<
  typeof updateFeatureFlagRequestSchema
>
export type SetFeatureFlagOverrideRequest = z.infer<
  typeof setFeatureFlagOverrideRequestSchema
>
export type FeatureFlagOverride = z.infer<typeof featureFlagOverrideSchema>
export type FeatureFlag = z.infer<typeof featureFlagSchema>
export type FeatureFlagList = z.infer<typeof featureFlagListSchema>
