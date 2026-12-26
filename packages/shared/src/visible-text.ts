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

export function visibleTexts(texts: readonly string[]): string[] {
  return texts.map(cleanText).filter((text) => VISIBLE_CHARACTER.test(text))
}

function cleanString(message: string) {
  return z.string(message).overwrite(cleanText)
}

function cleanText(text: string): string {
  return text.replace(CONTROL_CHARACTERS, " ").trim()
}
