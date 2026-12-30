import { and, eq } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import { gameSession, player, venue } from "../../../db/schema/index.js"
import type {
  PlayerAttributes,
  PlayerAttributesReader,
} from "../application/ports/player-attributes-reader.js"
import type { VestSetReader } from "../application/ports/vest-set-reader.js"
import type { SessionRef } from "../application/session-ref.js"
import type { VestColor } from "../domain/team-colors.js"
import { isSession } from "./session-rows.js"

/** What only the draw needs, apart from what every member reads. */
export class DrizzleDrawSources
  implements PlayerAttributesReader, VestSetReader
{
  constructor(private readonly db: Database) {}

  async readAttributes(
    groupId: string
  ): Promise<Map<string, PlayerAttributes>> {
    const rows = await this.db
      .select({
        id: player.id,
        skill: player.skill,
        fieldPosition: player.fieldPosition,
        pace: player.pace,
      })
      .from(player)
      .where(eq(player.groupId, groupId))
    return new Map(rows.map(({ id, ...attributes }) => [id, attributes]))
  }

  async readVestSet(ref: SessionRef): Promise<readonly VestColor[]> {
    const [found] = await this.db
      .select({ vestSet: venue.vestSet })
      .from(gameSession)
      .innerJoin(
        venue,
        and(
          eq(venue.groupId, gameSession.groupId),
          eq(venue.id, gameSession.venueId)
        )
      )
      .where(isSession(ref))
    if (!found) throw new Error("Session without a venue")
    return found.vestSet
  }
}
