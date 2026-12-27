export interface OwnerPlayer {
  readonly name: string
  readonly nickname: null
  readonly position: "outfield"
  readonly type: "regular"
  readonly status: "active"
  readonly elo: number
  readonly skill: "medium"
  readonly fieldPosition: "midfield"
  readonly pace: "medium"
  /** `null` means not rated yet. */
  readonly attributesRatedAt: null
}

export function ownerPlayer(name: string, initialElo: number): OwnerPlayer {
  return {
    name,
    nickname: null,
    position: "outfield",
    type: "regular",
    status: "active",
    elo: initialElo,
    skill: "medium",
    fieldPosition: "midfield",
    pace: "medium",
    attributesRatedAt: null,
  }
}
