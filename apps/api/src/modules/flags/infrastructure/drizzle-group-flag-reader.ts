import { and, asc, eq } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import { featureFlag, featureFlagOverride } from "../../../db/schema/index.js"
import type {
  GroupFlag,
  GroupFlagReader,
} from "../application/ports/group-flag-reader.js"

export class DrizzleGroupFlagReader implements GroupFlagReader {
  constructor(private readonly db: Database) {}

  async listFor(groupId: string): Promise<readonly GroupFlag[]> {
    // Awaited here: the query itself would run again for each one who awaits it.
    return await this.db
      .select({
        key: featureFlag.key,
        enabledByDefault: featureFlag.enabledByDefault,
        override: featureFlagOverride.enabled,
      })
      .from(featureFlag)
      .leftJoin(
        featureFlagOverride,
        and(
          eq(featureFlagOverride.flagKey, featureFlag.key),
          eq(featureFlagOverride.groupId, groupId)
        )
      )
      .orderBy(asc(featureFlag.key))
  }
}
