import { NEW_PLAYER_DEFAULTS } from "../../../kernel/new-player.js"

export type OwnerPlayer = typeof NEW_PLAYER_DEFAULTS & {
  readonly name: string
  readonly elo: number
}

export function ownerPlayer(name: string, initialElo: number): OwnerPlayer {
  return { ...NEW_PLAYER_DEFAULTS, name, elo: initialElo }
}
