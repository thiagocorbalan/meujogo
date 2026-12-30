export const PLAYER_REGISTRY = Symbol("PlayerRegistry")

export interface PlayerRef {
  readonly groupId: string
  readonly playerId: string
}

export interface Injury extends PlayerRef {
  /** `null` when it did not come from a session. */
  readonly sessionId: string | null
  readonly injuredAt: Date
}

/** The player in the group, whatever the session. Lock the sessions first. */
export interface PlayerRegistry {
  /** Answers the id, or `null` when the group has no such player. */
  lock(ref: PlayerRef): Promise<string | null>
  /** Answers the id, or `null` when the account has no player in the group. */
  lockByAccount(owner: {
    readonly groupId: string
    readonly userId: string
  }): Promise<string | null>
  saveStatus(ref: PlayerRef, status: "active" | "injured"): Promise<void>
  /** Keeps the one that is already open. */
  openInjury(injury: Injury): Promise<void>
  /** Who has no open injury stays as they are. */
  releaseInjury(ref: PlayerRef, releasedAt: Date): Promise<void>
}
