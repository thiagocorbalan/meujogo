import type {
  GoalkeeperMode,
  NewPlayer,
  OwnPlayerChanges,
  Player,
  PlayerChanges,
  PlayerRating,
  PlayerStatus,
  PlayerUpdate,
} from "../../domain/player.js"

export const PLAYER_REPOSITORY = Symbol("PlayerRepository")

export interface PlayerRef {
  readonly groupId: string
  readonly playerId: string
}

export interface PlayerOwner {
  readonly groupId: string
  readonly userId: string
}

/**
 * `null` always means that the group has no such player. Editing by id,
 * the photo and the rating included, throws `PlayerRemovedError` when the account
 * behind the player was deleted; `delete` does not look at it.
 */
export interface PlayerRepository {
  findInitialElo(groupId: string): Promise<number>
  findGoalkeeperMode(groupId: string): Promise<GoalkeeperMode>
  /** Saves all or none and returns them in the order received. */
  create(groupId: string, players: readonly NewPlayer[]): Promise<Player[]>
  list(filter: { groupId: string; status?: PlayerStatus }): Promise<Player[]>
  find(ref: PlayerRef): Promise<Player | null>
  update(ref: PlayerRef, changes: PlayerChanges): Promise<PlayerUpdate | null>
  /** Saves all or none, in any order; `null` when the group misses one of them. */
  rate(
    groupId: string,
    ratings: readonly PlayerRating[],
    attributesRatedAt: Date
  ): Promise<Player[] | null>
  updateOwn(
    owner: PlayerOwner,
    changes: OwnPlayerChanges
  ): Promise<PlayerUpdate | null>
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
