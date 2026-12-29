import type {
  GoalkeeperMode,
  NewPlayer,
  Player,
  PlayerChanges,
  PlayerRating,
  PlayerStatus,
} from "../../domain/player.js"

export const PLAYER_REPOSITORY = Symbol("PlayerRepository")

export interface PlayerRef {
  readonly groupId: string
  readonly playerId: string
}

/** `null` always means that the group has no such player. */
export interface PlayerRepository {
  findInitialElo(groupId: string): Promise<number>
  findGoalkeeperMode(groupId: string): Promise<GoalkeeperMode>
  /** Saves all or none and returns them in the order received. */
  create(groupId: string, players: readonly NewPlayer[]): Promise<Player[]>
  list(filter: { groupId: string; status?: PlayerStatus }): Promise<Player[]>
  find(ref: PlayerRef): Promise<Player | null>
  update(ref: PlayerRef, changes: PlayerChanges): Promise<Player | null>
  /** Saves all or none, in any order; `null` when the group misses one of them. */
  rate(
    groupId: string,
    ratings: readonly PlayerRating[],
    attributesRatedAt: Date
  ): Promise<Player[] | null>
  updateNickname(input: {
    groupId: string
    userId: string
    nickname: string | null
  }): Promise<Player | null>
  /** Two calls at the same time never return the same previous key. */
  replaceAvatar(
    ref: PlayerRef,
    avatarKey: string
  ): Promise<{ previousKey: string | null } | null>
  /**
   * Throws `PlayerRequestedError` while someone waits to join as the player, and
   * `PlayerHasHistoryError` when something else still points to it.
   */
  delete(ref: PlayerRef): Promise<{ avatarKey: string | null } | null>
}
