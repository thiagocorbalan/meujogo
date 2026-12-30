export const PLAYER_ATTRIBUTES_READER = Symbol("PlayerAttributesReader")

/** Seen only by the owner and the admins (RN-216). */
export interface PlayerAttributes {
  readonly skill: "low" | "medium" | "high"
  readonly fieldPosition: "defense" | "midfield" | "attack"
  readonly pace: "slow" | "medium" | "fast"
}

export interface PlayerAttributesReader {
  /** By the id of each player of the group. */
  readAttributes(
    groupId: string
  ): Promise<ReadonlyMap<string, PlayerAttributes>>
}
