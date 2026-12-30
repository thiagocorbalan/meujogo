export const PLAYER_GAMES = Symbol("PlayerGames")

export interface PlayerStatusChange {
  readonly groupId: string
  readonly playerId: string
  readonly status: "active" | "inactive"
  /** The account of who changed it. */
  readonly changedBy: string
}

export interface PlayerGoalChange {
  readonly groupId: string
  readonly playerId: string
  /** The account of who changed it. */
  readonly changedBy: string
}

/**
 * Both answer whether a game changed. Whoever called tells it through
 * `OpenGames`, together with what changed in the player.
 */
export interface PlayerGames {
  /**
   * Takes who becomes a goalkeeper from the queue of the open games to their
   * goal. Throws, and moves nobody, when the player is confirmed or in the queue
   * of a game whose goal has no room for one more. Call it in the transaction of
   * the change of position and before writing the player.
   */
  moveToGoal(change: PlayerGoalChange): Promise<boolean>
  /**
   * Takes the change to the injuries and to the sessions that have not started.
   * Call it in the transaction of the change and before writing the player:
   * sessions are always locked before players.
   */
  statusChanged(change: PlayerStatusChange): Promise<boolean>
}
