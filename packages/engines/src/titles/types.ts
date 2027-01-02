export type NightTitleType =
  | "night_champion"
  | "top_scorer"
  | "top_assister"
  | "best_goalkeeper"
  | "unbeaten"
  | "rising_elo"

export interface TitleWinner {
  readonly playerId: string
  /**
   * The position of a champion, the goals, the assists, the goals conceded, the nights
   * unbeaten, the ELO gained or the titles of a legend.
   */
  readonly value: number
}

export interface NightTitle {
  readonly type: NightTitleType
  /** Everyone who shares it, by id, and never nobody. */
  readonly winners: readonly TitleWinner[]
}
