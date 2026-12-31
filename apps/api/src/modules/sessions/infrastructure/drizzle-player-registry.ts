import { and, asc, eq, inArray, isNull, type SQL } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import { player, playerInjury } from "../../../db/schema/index.js"
import type {
  Injury,
  PlayerRef,
  PlayerRegistry,
} from "../application/ports/player-registry.js"

export class DrizzlePlayerRegistry implements PlayerRegistry {
  constructor(private readonly db: Database) {}

  lock(ref: PlayerRef): Promise<string | null> {
    return this.lockWhere(isPlayer(ref))
  }

  async lockAll(groupId: string, playerIds: readonly string[]): Promise<void> {
    await this.db
      .select({ id: player.id })
      .from(player)
      .where(
        and(eq(player.groupId, groupId), inArray(player.id, [...playerIds]))
      )
      .orderBy(asc(player.id))
      .for("no key update")
  }

  lockByAccount({
    groupId,
    userId,
  }: {
    groupId: string
    userId: string
  }): Promise<string | null> {
    return this.lockWhere(
      and(eq(player.groupId, groupId), eq(player.userId, userId))
    )
  }

  async saveStatus(
    ref: PlayerRef,
    status: "active" | "injured"
  ): Promise<void> {
    await this.db.update(player).set({ status }).where(isPlayer(ref))
  }

  async openInjury({
    groupId,
    playerId,
    sessionId,
    injuredAt,
  }: Injury): Promise<void> {
    await this.db
      .insert(playerInjury)
      .values({ groupId, playerId, sessionId, injuredAt })
      .onConflictDoNothing({
        target: playerInjury.playerId,
        where: isNull(playerInjury.releasedAt),
      })
  }

  async eraseInjury({
    groupId,
    playerId,
    sessionId,
    injuredAt,
  }: Injury): Promise<boolean> {
    const [erased] = await this.db
      .delete(playerInjury)
      .where(
        and(
          eq(playerInjury.groupId, groupId),
          eq(playerInjury.playerId, playerId),
          eq(playerInjury.sessionId, sessionId),
          eq(playerInjury.injuredAt, injuredAt)
        )
      )
      .returning({ releasedAt: playerInjury.releasedAt })
    return erased?.releasedAt === null
  }

  async releaseInjury(
    { groupId, playerId }: PlayerRef,
    releasedAt: Date
  ): Promise<void> {
    await this.db
      .update(playerInjury)
      .set({ releasedAt })
      .where(
        and(
          eq(playerInjury.groupId, groupId),
          eq(playerInjury.playerId, playerId),
          isNull(playerInjury.releasedAt)
        )
      )
  }

  private async lockWhere(condition: SQL | undefined): Promise<string | null> {
    const [locked] = await this.db
      .select({ id: player.id })
      .from(player)
      .where(condition)
      .for("no key update")
    return locked?.id ?? null
  }
}

function isPlayer({ groupId, playerId }: PlayerRef): SQL | undefined {
  return and(eq(player.groupId, groupId), eq(player.id, playerId))
}
