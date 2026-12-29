import { accentColorFadesOn, normalizeSlug, suggestAccentColor } from "@meujogo/engines"
import { updateGroupIdentityRequestSchema, type UpdateGroupIdentityRequest } from "@meujogo/shared"
import { toHex } from "@meujogo/ui/components/mj/color-picker"

/** The texts of the fields. Without a color, the group has an empty one. */
export type IdentityTexts = { name: string; slug: string; accentColor: string }

export type IdentityField = keyof IdentityTexts

export type IdentityErrors = Partial<Record<IdentityField, string>>

type Parsed =
  | { request: UpdateGroupIdentityRequest; errors: null }
  | { request: null; errors: IdentityErrors }

const HEX_COLOR = /^#[0-9A-F]{6}$/

const FADED_TEXTS = {
  light: "Essa cor some no fundo claro. Que tal esta?",
  dark: "Essa cor some no fundo escuro. Que tal esta?",
} as const

/** What each field means: spaces, capitals, accents and a whole pasted address are not mistakes. */
const CLEAN: Record<IdentityField, (text: string) => string> = {
  name: (text) => text.trim(),
  slug: toSlug,
  accentColor: (text) => toHex(text).trim(),
}

/** The fields that are not as they are saved, clean. */
export function changesOf(saved: IdentityTexts, edits: Partial<IdentityTexts>): Partial<IdentityTexts> {
  return Object.fromEntries(
    Object.entries(edits)
      .map(([field, text]) => [field, CLEAN[field as IdentityField](text)] as const)
      .filter(([field, text]) => text !== saved[field as IdentityField])
  )
}

export function parseChanges(changes: Partial<IdentityTexts>): Parsed {
  const result = updateGroupIdentityRequestSchema.safeParse(
    changes.accentColor === "" ? { ...changes, accentColor: null } : changes
  )
  const errors: IdentityErrors = {}
  for (const { path, message } of result.error?.issues ?? []) errors[path[0] as IdentityField] ??= message
  const faded = changes.accentColor === undefined ? null : fadedColor(changes.accentColor)
  if (faded) errors.accentColor = faded.error
  return result.success && !faded ? { request: result.data, errors: null } : { request: null, errors }
}

/** `null` for a color that stands out and for a text that is not a color. */
export function fadedColor(text: string): { error: string; suggestion: string } | null {
  const color = toColor(text)
  const background = color && accentColorFadesOn(color)
  return background ? { error: FADED_TEXTS[background], suggestion: suggestAccentColor(color) } : null
}

export function toColor(text: string): string | null {
  const hex = toHex(text)
  return HEX_COLOR.test(hex) ? hex : null
}

/** Takes a whole pasted address too. */
export function toSlug(text: string): string {
  const address = text.split(/\/g\//i).at(-1) ?? ""
  return normalizeSlug(address.split(/[/?#]/)[0] ?? "")
}
