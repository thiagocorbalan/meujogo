import { NEW_PLAYER_DEFAULTS } from "../../../kernel/new-player.js"
import { PlayerRemovedError } from "./player-errors.js"

export type PlayerStatus = "active" | "injured" | "inactive"

export type GoalkeeperMode = "fixed" | "per_team" | "none"

export interface PlayerAttributes {
  readonly skill: "low" | "medium" | "high"
  readonly fieldPosition: "defense" | "midfield" | "attack"
  readonly pace: "slow" | "medium" | "fast"
}

export interface PlayerRating extends PlayerAttributes {
  readonly playerId: string
}

export interface PlayerProfile extends PlayerAttributes {
  readonly name: string
  readonly nickname: string | null
  readonly position: "outfield" | "goalkeeper"
  readonly type: "regular" | "guest"
}

export interface NewPlayer extends PlayerProfile {
  readonly status: PlayerStatus
  readonly elo: number
  /** `null` means not rated yet. */
  readonly attributesRatedAt: Date | null
}

export interface Player extends NewPlayer {
  readonly id: string
  readonly userId: string | null
  readonly avatarKey: string | null
  /** When the account behind the player was deleted. */
  readonly removedAt: Date | null
}

/** The player before and after a write. */
export interface PlayerUpdate {
  readonly previous: Player
  readonly current: Player
}

export type PlayerInput = Partial<PlayerProfile> & Pick<PlayerProfile, "name">

export type PlayerChanges = Partial<
  Omit<NewPlayer, "elo" | "attributesRatedAt"> & { attributesRatedAt: Date }
>

/** What the person behind the player changes alone. */
export interface OwnPlayerChanges {
  readonly name?: string | undefined
  readonly nickname?: string | null | undefined
}

const SHOWN_IN_GAMES = [
  "name",
  "nickname",
  "position",
  "type",
  "status",
] as const satisfies readonly (keyof Player)[]

const PORTUGUESE_ORDER = new Intl.Collator("pt-BR")

export function newPlayer(
  input: PlayerInput,
  { initialElo, now }: { initialElo: number; now: Date }
): NewPlayer {
  return {
    ...NEW_PLAYER_DEFAULTS,
    ...input,
    elo: initialElo,
    ...(ratesAttributes(input) && { attributesRatedAt: now }),
  }
}

export function playerChanges(
  input: Partial<PlayerProfile>,
  now: Date
): PlayerChanges {
  return ratesAttributes(input) ? { ...input, attributesRatedAt: now } : input
}

/** Whether the write changed what every member sees in the games. */
export function changesGames({ previous, current }: PlayerUpdate): boolean {
  return SHOWN_IN_GAMES.some((field) => previous[field] !== current[field])
}

/** To decide by it, lock the player first. */
export function requireNotRemoved({
  removedAt,
}: Pick<Player, "removedAt">): void {
  if (removedAt) throw new PlayerRemovedError()
}

/** Without a goalkeeper strategy, goalkeepers are drawn as outfield players. */
export function usesAttributes(
  { position }: Pick<Player, "position">,
  goalkeeperMode: GoalkeeperMode
): boolean {
  return position === "outfield" || goalkeeperMode === "none"
}

type RatingRow = Pick<Player, "id" | "name" | "nickname" | "attributesRatedAt">

/** Who is not rated yet comes first; then, the name shown on the screen. */
export function compareForRating(one: RatingRow, other: RatingRow): number {
  return (
    Number(one.attributesRatedAt !== null) -
      Number(other.attributesRatedAt !== null) ||
    PORTUGUESE_ORDER.compare(shownName(one), shownName(other)) ||
    PORTUGUESE_ORDER.compare(one.id, other.id)
  )
}

function shownName({ name, nickname }: RatingRow): string {
  return nickname ?? name
}

function ratesAttributes(input: Partial<PlayerAttributes>): boolean {
  return Boolean(input.skill ?? input.fieldPosition ?? input.pace)
}
