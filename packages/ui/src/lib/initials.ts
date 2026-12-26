/** Primeira letra do primeiro e do último nome. */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/)
  const ends = words.length > 1 ? [words[0], words[words.length - 1]] : words
  return ends.map((word) => Array.from(word)[0] ?? "").join("").toUpperCase()
}
