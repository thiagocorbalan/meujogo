import type { Player } from "@meujogo/shared"

type Names = Pick<Player, "name" | "nickname">

export function displayName({ name, nickname }: Names): string {
  return nickname ?? name
}

export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/)
  const ends = words.length > 1 ? [words[0], words[words.length - 1]] : words
  // By code point, so a character outside the basic plane is not cut in half.
  return ends.map((word) => Array.from(word)[0] ?? "").join("").toUpperCase()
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
