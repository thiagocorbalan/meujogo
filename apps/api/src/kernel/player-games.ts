export const PLAYER_GAMES = Symbol("PlayerGames")

export interface PlayerStatusChange {
  readonly groupId: string
  readonly playerId: string
  readonly status: "active" | "inactive"
  /** The account of who changed it. */
  readonly changedBy: string
}

export interface PlayerGames {
  /**
   * Throws when the player is confirmed or in the queue of an open game whose
   * goal has no room for one more goalkeeper. Call it in the transaction of the change of
   * position and before writing the player.
   */
  requireRoomInGoal(player: {
    readonly groupId: string
    readonly playerId: string
  }): Promise<void>
  /**
   * Takes the change to the injuries and to the sessions that have not started.
   * Call it in the transaction of the change and before writing the player:
   * sessions are always locked before players.
   */
  statusChanged(change: PlayerStatusChange): Promise<void>
}
