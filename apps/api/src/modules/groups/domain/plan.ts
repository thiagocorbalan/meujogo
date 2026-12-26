export interface GroupPlan {
  readonly plan: "free"
  readonly showAds: boolean
  /** `null` means no limit. */
  readonly historyMonths: number | null
  /** `null` means no limit. */
  readonly maxPlayers: number | null
}

export const FREE_PLAN: GroupPlan = {
  plan: "free",
  showAds: true,
  historyMonths: null,
  maxPlayers: null,
}
