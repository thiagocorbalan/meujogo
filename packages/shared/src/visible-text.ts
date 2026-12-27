import { z } from "zod"

const CONTROL_CHARACTERS = /\p{Cc}+/gu
// U+2800 is a blank Braille cell: Unicode counts it as a symbol, but nothing shows.
const VISIBLE_CHARACTER =
  /[^\p{White_Space}\p{Cf}\p{Default_Ignorable_Code_Point}\u2800]/u

export function requiredText(message: string) {
  return cleanString(message).regex(VISIBLE_CHARACTER, message)
}

export function nullableText(message: string) {
  return cleanString(message)
    .transform((text) => (VISIBLE_CHARACTER.test(text) ? text : null))
    .nullable()
}

interface LimitedTextMessages {
  readonly invalid: string
  readonly tooLong: string
}

/** `max` counts code points of the clean text, as Postgres does. */
export function limitedRequiredText(
  max: number,
  { invalid, tooLong }: LimitedTextMessages
) {
  return cleanString(invalid)
    .regex(VISIBLE_CHARACTER, { error: invalid, abort: true })
    .max(max, tooLong)
}

/** `max` counts code points of the clean text, as Postgres does. */
export function limitedNullableText(
  max: number,
  { invalid, tooLong }: LimitedTextMessages
) {
  return nullableText(invalid).pipe(z.string().max(max, tooLong).nullable())
}

/** Turns a text with nothing to show into an empty one, for the list to drop. */
export function limitedLine(
  max: number,
  { invalid, tooLong }: LimitedTextMessages
) {
  return z
    .string(invalid)
    .overwrite((text) => (isBlank(text) ? "" : cleanText(text)))
    .max(max, tooLong)
}

export function isBlank(text: string): boolean {
  return !VISIBLE_CHARACTER.test(cleanText(text))
}

/** The clean text without the invisible characters at its start; empty when nothing shows. */
export function fromFirstVisible(text: string): string {
  const clean = cleanText(text)
  const start = clean.search(VISIBLE_CHARACTER)
  return start === -1 ? "" : clean.slice(start)
}

/**
 * The clean text, cut at `max` code points; empty when nothing shows.
 * The cut drops the invisible start, which could take the whole text.
 */
export function clippedText(text: string, max: number): string {
  if (isBlank(text)) return ""
  const clean = cleanText(text)
  if (Array.from(clean).length <= max) return clean
  return Array.from(fromFirstVisible(clean)).slice(0, max).join("").trimEnd()
}

function cleanString(message: string) {
  return z.string(message).overwrite(cleanText)
}

function cleanText(text: string): string {
  return text.replace(CONTROL_CHARACTERS, " ").trim()
}
