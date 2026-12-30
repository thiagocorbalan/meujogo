export const PLAYER_GAMES = Symbol("PlayerGames")

export interface PlayerStatusChange {
  readonly groupId: string
  readonly playerId: string
  readonly status: "active" | "injured" | "inactive"
  /** The account of who changed it. */
  readonly changedBy: string
}

export interface PlayerGames {
  /**
   * Takes the change to the injuries and to the sessions that have not started.
   * Call it in the transaction of the change and before writing the player:
   * sessions are always locked before players.
   */
  statusChanged(change: PlayerStatusChange): Promise<void>
}
