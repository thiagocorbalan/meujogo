// With its combining marks, so a decomposed accent stays on the letter.
const LETTER_OR_NUMBER = /[\p{L}\p{N}]\p{M}*/u

/** First letter of the first and of the last word; emoji and punctuation do not count. */
export function initialsOf(name: string): string {
  const initials = name.split(/\s+/).flatMap((word) => LETTER_OR_NUMBER.exec(word)?.[0] ?? [])
  const ends = initials.length > 1 ? [initials[0], initials[initials.length - 1]] : initials
  return ends.join("").toUpperCase()
}
