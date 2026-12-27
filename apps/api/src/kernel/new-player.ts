/** What a player starts with when only the name is known. */
export const NEW_PLAYER_DEFAULTS = {
  nickname: null,
  position: "outfield",
  type: "regular",
  status: "active",
  skill: "medium",
  fieldPosition: "midfield",
  pace: "medium",
  /** `null` means not rated yet. */
  attributesRatedAt: null,
} as const
