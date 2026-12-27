import { createPlayerRequestSchema, type Player } from "@meujogo/shared"

type Names = Pick<Player, "name" | "nickname">

export const POSITION_LABELS: Record<Player["position"], string> = { outfield: "Linha", goalkeeper: "Goleiro" }

export const POSITIONS = [
  { value: "outfield", label: POSITION_LABELS.outfield },
  { value: "goalkeeper", label: POSITION_LABELS.goalkeeper },
] as const

export function displayName({ name, nickname }: Names): string {
  return nickname ?? name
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

/** As typed in the form. */
export type NameTexts = { name: string; nickname: string }

type NamesReading = {
  names: Names | null
  errors: Partial<NameTexts>
}

/** Checks only what was changed: a player from before the maximums can have a longer text, and keep it. */
export function readNames(player: Names | null, { name, nickname }: NameTexts): NamesReading {
  const current = { name: player?.name ?? "", nickname: player?.nickname ?? null }
  const parsed = player
    ? createPlayerRequestSchema.partial().safeParse({
        name: isSameText(name, current.name) ? undefined : name,
        nickname: isSameText(nickname, current.nickname ?? "") ? undefined : nickname,
      })
    : createPlayerRequestSchema.safeParse({ name, nickname })
  if (!parsed.success) {
    const messageOf = (field: keyof NameTexts) => parsed.error.issues.find(({ path }) => path[0] === field)?.message
    return { names: null, errors: { name: messageOf("name"), nickname: messageOf("nickname") } }
  }
  const { name: newName = current.name, nickname: newNickname = current.nickname } = parsed.data
  return { names: { name: newName, nickname: newNickname }, errors: {} }
}

function isSameText(typed: string, saved: string): boolean {
  return typed.trim() === saved.trim()
}
