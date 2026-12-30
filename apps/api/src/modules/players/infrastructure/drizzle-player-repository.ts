import { and, asc, eq, inArray, type SQL } from "drizzle-orm"
import { randomUUID } from "node:crypto"
import type { Database } from "../../../db/database.js"
import { isForeignKeyViolation } from "../../../db/postgres-error.js"
import {
  REQUESTED_PLAYER_KEY,
  groupSettings,
  player,
} from "../../../db/schema/index.js"
import type {
  PlayerOwner,
  PlayerRef,
  PlayerRepository,
} from "../application/ports/player-repository.js"
import {
  PlayerHasHistoryError,
  PlayerRequestedError,
} from "../domain/player-errors.js"
import {
  requireNotRemoved,
  type GoalkeeperMode,
  type NewPlayer,
  type OwnPlayerChanges,
  type Player,
  type PlayerAttributes,
  type PlayerChanges,
  type PlayerRating,
  type PlayerStatus,
  type PlayerUpdate,
} from "../domain/player.js"

const PLAYER_COLUMNS = {
  id: player.id,
  userId: player.userId,
  name: player.name,
  nickname: player.nickname,
  position: player.position,
  type: player.type,
  status: player.status,
  elo: player.elo,
  skill: player.skill,
  fieldPosition: player.fieldPosition,
  pace: player.pace,
  attributesRatedAt: player.attributesRatedAt,
  avatarKey: player.avatarKey,
  removedAt: player.removedAt,
}

export class DrizzlePlayerRepository implements PlayerRepository {
  constructor(private readonly db: Database) {}

  async findInitialElo(groupId: string): Promise<number> {
    return (await this.findSettings(groupId)).initialElo
  }

  async findGoalkeeperMode(groupId: string): Promise<GoalkeeperMode> {
    return (await this.findSettings(groupId)).goalkeeperMode
  }

  async create(
    groupId: string,
    players: readonly NewPlayer[]
  ): Promise<Player[]> {
    const rows = players.map((row) => ({ id: randomUUID(), groupId, ...row }))
    const created = await this.db
      .insert(player)
      .values(rows)
      .returning(PLAYER_COLUMNS)
    // Postgres does not promise the order of `returning`.
    const byId = new Map(created.map((row) => [row.id, row]))
    return rows.flatMap(({ id }) => byId.get(id) ?? [])
  }

  list(filter: { groupId: string; status?: PlayerStatus }): Promise<Player[]> {
    return this.db
      .select(PLAYER_COLUMNS)
      .from(player)
      .where(
        and(
          eq(player.groupId, filter.groupId),
          filter.status && eq(player.status, filter.status)
        )
      )
      .orderBy(asc(player.name), asc(player.id))
  }

  async find(ref: PlayerRef): Promise<Player | null> {
    const [found] = await this.db
      .select(PLAYER_COLUMNS)
      .from(player)
      .where(isPlayer(ref))
    return found ?? null
  }

  update(ref: PlayerRef, changes: PlayerChanges): Promise<PlayerUpdate | null> {
    return this.updateWhere(isPlayer(ref), changes)
  }

  rate(
    groupId: string,
    ratings: readonly PlayerRating[],
    attributesRatedAt: Date
  ): Promise<Player[] | null> {
    return this.db.transaction(async (tx) => {
      // The fixed order keeps two batches from waiting for each other's rows, and
      // the keys do not change, so rows that point to the players need not wait.
      const locked = await tx
        .select({ id: player.id, removedAt: player.removedAt })
        .from(player)
        .where(isOneOf(groupId, ratings))
        .orderBy(asc(player.id))
        .for("no key update")
      if (locked.length < ratings.length) return null
      locked.forEach(requireNotRemoved)

      const rated: Player[] = []
      for (const { attributes, players } of byAttributes(ratings)) {
        const updated = await tx
          .update(player)
          .set({ ...attributes, attributesRatedAt })
          .where(isOneOf(groupId, players))
          .returning(PLAYER_COLUMNS)
        rated.push(...updated)
      }
      return rated
    })
  }

  updateOwn(
    { groupId, userId }: PlayerOwner,
    changes: OwnPlayerChanges
  ): Promise<PlayerUpdate | null> {
    return this.updateWhere(
      and(eq(player.groupId, groupId), eq(player.userId, userId)),
      changes
    )
  }

  replaceAvatar(
    ref: PlayerRef,
    avatarKey: string
  ): Promise<{ previousKey: string | null } | null> {
    return this.db.transaction(async (tx) => {
      const [current] = await tx
        .select({
          previousKey: player.avatarKey,
          removedAt: player.removedAt,
        })
        .from(player)
        .where(isPlayer(ref))
        .for("update")
      if (!current) return null
      requireNotRemoved(current)
      await tx.update(player).set({ avatarKey }).where(isPlayer(ref))
      return { previousKey: current.previousKey }
    })
  }

  async delete(ref: PlayerRef): Promise<{ avatarKey: string | null } | null> {
    try {
      const [deleted] = await this.db
        .delete(player)
        .where(isPlayer(ref))
        .returning({ avatarKey: player.avatarKey })
      return deleted ?? null
    } catch (error) {
      if (isForeignKeyViolation(error, REQUESTED_PLAYER_KEY)) {
        throw new PlayerRequestedError()
      }
      if (isForeignKeyViolation(error)) throw new PlayerHasHistoryError()
      throw error
    }
  }

  /** For a condition that reaches one player at most. */
  private updateWhere(
    condition: SQL | undefined,
    changes: PlayerChanges | OwnPlayerChanges
  ): Promise<PlayerUpdate | null> {
    return this.db.transaction(async (tx) => {
      const [previous] = await tx
        .select(PLAYER_COLUMNS)
        .from(player)
        .where(condition)
        .for("no key update")
      if (!previous) return null
      requireNotRemoved(previous)
      const [current] = await tx
        .update(player)
        .set(changes)
        .where(condition)
        .returning(PLAYER_COLUMNS)
      if (!current) throw new Error("Player was not updated")
      return { previous, current }
    })
  }

  private async findSettings(
    groupId: string
  ): Promise<{ initialElo: number; goalkeeperMode: GoalkeeperMode }> {
    const [settings] = await this.db
      .select({
        initialElo: groupSettings.initialElo,
        goalkeeperMode: groupSettings.goalkeeperMode,
      })
      .from(groupSettings)
      .where(eq(groupSettings.groupId, groupId))
    if (!settings) throw new Error("Group without settings")
    return settings
  }
}

function isPlayer({ groupId, playerId }: PlayerRef): SQL | undefined {
  return and(eq(player.groupId, groupId), eq(player.id, playerId))
}

function isOneOf(
  groupId: string,
  players: readonly Pick<PlayerRef, "playerId">[]
): SQL | undefined {
  const ids = players.map(({ playerId }) => playerId)
  return and(eq(player.groupId, groupId), inArray(player.id, ids))
}

interface SameAttributes {
  attributes: PlayerAttributes
  players: PlayerRating[]
}

/** One update per set of values, at most 27, instead of one per player. */
function byAttributes(ratings: readonly PlayerRating[]): SameAttributes[] {
  const groups = new Map<string, SameAttributes>()
  for (const rating of ratings) {
    const { skill, fieldPosition, pace } = rating
    const key = [skill, fieldPosition, pace].join()
    const group = groups.get(key) ?? {
      attributes: { skill, fieldPosition, pace },
      players: [],
    }
    group.players.push(rating)
    groups.set(key, group)
  }
  return [...groups.values()]
}
