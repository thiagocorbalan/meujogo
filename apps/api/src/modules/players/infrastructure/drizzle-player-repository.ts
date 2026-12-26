import { and, asc, eq, type SQL } from "drizzle-orm"
import { randomUUID } from "node:crypto"
import type { Database } from "../../../db/database.js"
import { groupSettings, player } from "../../../db/schema/index.js"
import type {
  PlayerRef,
  PlayerRepository,
} from "../application/ports/player-repository.js"
import { PlayerHasHistoryError } from "../domain/player-errors.js"
import type {
  NewPlayer,
  Player,
  PlayerChanges,
  PlayerStatus,
} from "../domain/player.js"

const FOREIGN_KEY_VIOLATION = "23503"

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
    const [settings] = await this.db
      .select({ initialElo: groupSettings.initialElo })
      .from(groupSettings)
      .where(eq(groupSettings.groupId, groupId))
    if (!settings) throw new Error("Group without settings")
    return settings.initialElo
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
      if (isForeignKeyViolation(error)) throw new PlayerHasHistoryError()
      throw error
    }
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

// Drizzle wraps the driver error, which carries the code, as the cause.
function isForeignKeyViolation(error: unknown): boolean {
  const cause = error instanceof Error ? error.cause : undefined
  return (
    cause instanceof Error &&
    "code" in cause &&
    cause.code === FOREIGN_KEY_VIOLATION
  )
}
