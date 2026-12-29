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
  PlayerRef,
  PlayerRepository,
} from "../application/ports/player-repository.js"
import {
  PlayerHasHistoryError,
  PlayerRequestedError,
} from "../domain/player-errors.js"
import type {
  GoalkeeperMode,
  NewPlayer,
  Player,
  PlayerAttributes,
  PlayerChanges,
  PlayerRating,
  PlayerStatus,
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

  update(ref: PlayerRef, changes: PlayerChanges): Promise<Player | null> {
    return this.updateWhere(isPlayer(ref), changes)
  }

  rate(
    groupId: string,
    ratings: readonly PlayerRating[],
    attributesRatedAt: Date
  ): Promise<Player[] | null> {
    return this.db.transaction(async (tx) => {
      // The fixed order keeps two batches from waiting for each other's rows.
      const locked = await tx
        .select({ id: player.id })
        .from(player)
        .where(isOneOf(groupId, ratings))
        .orderBy(asc(player.id))
        .for("update")
      if (locked.length < ratings.length) return null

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

  updateNickname(input: {
    groupId: string
    userId: string
    nickname: string | null
  }): Promise<Player | null> {
    const { groupId, userId, nickname } = input
    return this.updateWhere(
      and(eq(player.groupId, groupId), eq(player.userId, userId)),
      { nickname }
    )
  }

  replaceAvatar(
    ref: PlayerRef,
    avatarKey: string
  ): Promise<{ previousKey: string | null } | null> {
    return this.db.transaction(async (tx) => {
      const [current] = await tx
        .select({ previousKey: player.avatarKey })
        .from(player)
        .where(isPlayer(ref))
        .for("update")
      if (!current) return null
      await tx.update(player).set({ avatarKey }).where(isPlayer(ref))
      return current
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

  private async updateWhere(
    condition: SQL | undefined,
    changes: PlayerChanges
  ): Promise<Player | null> {
    const [updated] = await this.db
      .update(player)
      .set(changes)
      .where(condition)
      .returning(PLAYER_COLUMNS)
    return updated ?? null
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
