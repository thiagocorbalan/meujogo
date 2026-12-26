import type { Player } from "@meujogo/shared"

type Names = Pick<Player, "name" | "nickname">

export function displayName({ name, nickname }: Names): string {
  return nickname ?? name
}

// With its combining marks, so a decomposed accent stays on the letter.
const LETTER_OR_NUMBER = /[\p{L}\p{N}]\p{M}*/u

/** First letter of the first and of the last word; emoji and punctuation do not count. */
export function initialsOf(name: string): string {
  const initials = name.split(/\s+/).flatMap((word) => LETTER_OR_NUMBER.exec(word)?.[0] ?? [])
  const ends = initials.length > 1 ? [initials[0], initials[initials.length - 1]] : initials
  return ends.join("").toUpperCase()
}

export function matchesSearch({ name, nickname }: Names, search: string): boolean {
  const wanted = plain(search)
  return [name, nickname ?? ""].some((text) => plain(text).includes(wanted))
}

export function repeatedNames(names: readonly string[]): { name: string; count: number }[] {
  const byPlainName = new Map<string, { name: string; count: number }>()
  for (const name of names) {
    const seen = byPlainName.get(plain(name))
    if (seen) seen.count += 1
    else byPlainName.set(plain(name), { name, count: 1 })
  }
  return [...byPlainName.values()].filter(({ count }) => count > 1)
}

/** Without accents, case or spaces at the ends. */
export function plain(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase()
}
