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
}

export type PlayerInput = Partial<PlayerProfile> & Pick<PlayerProfile, "name">

export type PlayerChanges = Partial<
  Omit<NewPlayer, "elo" | "attributesRatedAt"> & { attributesRatedAt: Date }
>

const PORTUGUESE_ORDER = new Intl.Collator("pt-BR")

const DEFAULT_PROFILE: Omit<PlayerProfile, "name"> = {
  nickname: null,
  position: "outfield",
  type: "regular",
  skill: "medium",
  fieldPosition: "midfield",
  pace: "medium",
}

export function newPlayer(
  input: PlayerInput,
  { initialElo, now }: { initialElo: number; now: Date }
): NewPlayer {
  return {
    ...DEFAULT_PROFILE,
    ...input,
    status: "active",
    elo: initialElo,
    attributesRatedAt: ratesAttributes(input) ? now : null,
  }
}

export function playerChanges(
  input: Partial<PlayerProfile>,
  now: Date
): PlayerChanges {
  return ratesAttributes(input) ? { ...input, attributesRatedAt: now } : input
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
