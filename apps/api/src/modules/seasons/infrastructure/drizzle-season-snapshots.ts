import { and, asc, eq } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import { seasonSnapshot } from "../../../db/schema/index.js"
import type {
  SeasonSnapshot,
  SeasonSnapshotStore,
} from "../application/ports/season-snapshot-store.js"
import type { SeasonRef } from "../domain/season.js"

export class DrizzleSeasonSnapshots implements SeasonSnapshotStore {
  constructor(private readonly db: Database) {}

  listSnapshots({ groupId, seasonId }: SeasonRef): Promise<SeasonSnapshot[]> {
    return this.db
      .select({
        playerId: seasonSnapshot.playerId,
        position: seasonSnapshot.position,
        positionWithGuests: seasonSnapshot.positionWithGuests,
        isChampion: seasonSnapshot.isChampion,
        points: seasonSnapshot.points,
        matches: seasonSnapshot.gamesPlayed,
        wins: seasonSnapshot.wins,
        draws: seasonSnapshot.draws,
        losses: seasonSnapshot.losses,
        goals: seasonSnapshot.goals,
        assists: seasonSnapshot.assists,
        elo: seasonSnapshot.elo,
      })
      .from(seasonSnapshot)
      .where(
        and(
          eq(seasonSnapshot.groupId, groupId),
          eq(seasonSnapshot.seasonId, seasonId)
        )
      )
      .orderBy(asc(seasonSnapshot.playerId))
  }

  async saveSnapshots(
    { groupId, seasonId }: SeasonRef,
    snapshots: readonly SeasonSnapshot[]
  ): Promise<void> {
    if (snapshots.length === 0) return
    await this.db.insert(seasonSnapshot).values(
      snapshots.map(({ matches, ...numbers }) => ({
        ...numbers,
        ...{ groupId, seasonId, gamesPlayed: matches },
      }))
    )
  }
}
