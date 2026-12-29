import { NEW_PLAYER_DEFAULTS } from "../../../kernel/new-player.js"

export type PlayerPosition = "outfield" | "goalkeeper"

export interface ClaimablePlayer {
  readonly id: string
  readonly name: string
  readonly nickname: string | null
  readonly position: PlayerPosition
  readonly avatarKey: string | null
}

/** What someone who is not in the list tells about themselves. */
export interface Newcomer {
  readonly name: string
  readonly position: PlayerPosition
}

export type NewcomerPlayer = Omit<typeof NEW_PLAYER_DEFAULTS, "position"> &
  Newcomer & { readonly elo: number }

export function newcomerPlayer(
  { name, position }: Newcomer,
  initialElo: number
): NewcomerPlayer {
  return { ...NEW_PLAYER_DEFAULTS, name, position, elo: initialElo }
}

const PORTUGUESE_ORDER = new Intl.Collator("pt-BR")

export function byName(players: readonly ClaimablePlayer[]): ClaimablePlayer[] {
  return [...players].sort(
    (one, other) =>
      PORTUGUESE_ORDER.compare(one.name, other.name) ||
      PORTUGUESE_ORDER.compare(one.id, other.id)
  )
}
