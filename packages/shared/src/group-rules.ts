import { z } from "zod"
import { isBlank } from "./visible-text.ts"

export const MAX_GROUP_RULES = 20_000

const MAX_POSTGRES_INTEGER = 2_147_483_647

const RULES_REQUIRED = "Escreva as regras do grupo."
const RULES_TOO_LONG = "Passou do limite de 20 mil caracteres."
const VERSION_INVALID = "Versão inválida."

const CONTROL_EXCEPT_BREAKS_AND_TAB = /[^\P{Cc}\t\n\r]/gu
const LINE_BREAK = /\r\n?/g
const LONE_SURROGATE = /\p{Cs}/gu

export const saveGroupRulesRequestSchema = z.object({
  /** A text with nothing to show, of any length, becomes empty and clears the rules. */
  contentMd: z
    .string(RULES_REQUIRED)
    .overwrite(cleanRules)
    .overwrite((text) => (isBlank(text) ? "" : text))
    .refine((text) => countCodePoints(text) <= MAX_GROUP_RULES, RULES_TOO_LONG),
})

export const markGroupRulesSeenRequestSchema = z.object({
  version: z
    .int({ error: VERSION_INVALID, abort: true })
    .min(1, VERSION_INVALID)
    .max(MAX_POSTGRES_INTEGER, VERSION_INVALID),
})

export const groupRulesSchema = z.object({
  /** `null` when the group has no rules, never written or cleared. */
  rules: z
    .object({
      contentMd: z.string().min(1),
      version: z.int().min(1),
      updatedAt: z.iso.datetime(),
    })
    .nullable(),
  hasUnseenVersion: z.boolean(),
})

export type SaveGroupRulesRequest = z.infer<typeof saveGroupRulesRequestSchema>
export type MarkGroupRulesSeenRequest = z.infer<
  typeof markGroupRulesSeenRequestSchema
>
export type GroupRules = z.infer<typeof groupRulesSchema>

/** Counts what `MAX_GROUP_RULES` limits: the code points of the clean text, as Postgres does. */
export function countGroupRulesCharacters(text: string): number {
  return countCodePoints(cleanRules(text))
}

function cleanRules(text: string): string {
  return (
    text
      .replace(CONTROL_EXCEPT_BREAKS_AND_TAB, "")
      .replace(LINE_BREAK, "\n")
      // UTF-8 has no lone surrogate: the driver would swap it on the way to the database.
      .replace(LONE_SURROGATE, "\ufffd")
  )
}

function countCodePoints(text: string): number {
  return Array.from(text).length
}
