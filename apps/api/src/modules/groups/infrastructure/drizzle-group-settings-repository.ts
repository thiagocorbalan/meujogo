import { and, eq, isNull, sql, type SQL } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import { isLockTimeout } from "../../../db/postgres-error.js"
import { groupSettings, venue } from "../../../db/schema/index.js"
import type {
  GroupSettingsRepository,
  LockedGroupSettings,
} from "../application/ports/group-settings-repository.js"
import { SettingsBusyError } from "../domain/group-settings-errors.js"
import type {
  EditableGroupSettings,
  GroupSettings,
  GroupSettingsWithVenue,
  SettingsVenue,
} from "../domain/group-settings.js"

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0]

const SETTINGS_COLUMNS = {
  fieldPlayersPerTeam: groupSettings.fieldPlayersPerTeam,
  maxTeams: groupSettings.maxTeams,
  sessionDurationMin: groupSettings.sessionDurationMin,
  matchDurationMin: groupSettings.matchDurationMin,
  changeoverEnabled: groupSettings.changeoverEnabled,
  changeoverMin: groupSettings.changeoverMin,
  goalkeeperMode: groupSettings.goalkeeperMode,
  rotationMode: groupSettings.rotationMode,
  leftoverPolicy: groupSettings.leftoverPolicy,
  assistsEnabled: groupSettings.assistsEnabled,
  drawMode: groupSettings.drawMode,
  eloKFactor: groupSettings.eloKFactor,
  initialElo: groupSettings.initialElo,
  requiresApproval: groupSettings.requiresApproval,
}

export class DrizzleGroupSettingsRepository implements GroupSettingsRepository {
  constructor(private readonly db: Database) {}

  async find(groupId: string): Promise<GroupSettingsWithVenue> {
    const [found] = await this.db
      .select({ ...SETTINGS_COLUMNS, defaultVenueId: venue.id })
      .from(groupSettings)
      .leftJoin(
        venue,
        and(eq(venue.groupId, groupSettings.groupId), eq(venue.isDefault, true))
      )
      .where(eq(groupSettings.groupId, groupId))
    if (!found) throw new Error("Group without settings")
    return found
  }

  async change<Result>(
    groupId: string,
    work: (settings: LockedGroupSettings) => Promise<Result>
  ): Promise<Result> {
    try {
      return await this.db.transaction(async (tx) => {
        // Whoever waits holds a connection that the other groups need.
        await tx.execute(sql`set local lock_timeout = '1s'`)
        await lockSettings(tx, groupId)
        return work(new DrizzleLockedGroupSettings(tx, groupId))
      })
    } catch (error) {
      if (isLockTimeout(error)) throw new SettingsBusyError()
      throw error
    }
  }
}

class DrizzleLockedGroupSettings implements LockedGroupSettings {
  constructor(
    private readonly tx: Transaction,
    private readonly groupId: string
  ) {}

  async hasDefaultVenue(): Promise<boolean> {
    const found = await this.tx
      .select({ id: venue.id })
      .from(venue)
      .where(this.isDefaultVenue())
      .limit(1)
    return found.length > 0
  }

  async findActiveVenue(venueId: string): Promise<SettingsVenue | null> {
    const [found] = await this.tx
      .select({
        id: venue.id,
        isDefault: venue.isDefault,
        vestSet: venue.vestSet,
      })
      .from(venue)
      .where(and(this.isVenue(venueId), isNull(venue.archivedAt)))
    return found ?? null
  }

  async makeVenueDefault(venueId: string): Promise<void> {
    // The index of the single default does not wait for the end of the transaction.
    await this.tx
      .update(venue)
      .set({ isDefault: false })
      .where(this.isDefaultVenue())
    await this.tx
      .update(venue)
      .set({ isDefault: true })
      .where(this.isVenue(venueId))
  }

  async save(settings: EditableGroupSettings): Promise<GroupSettings> {
    const [saved] = await this.tx
      .update(groupSettings)
      .set(settings)
      .where(eq(groupSettings.groupId, this.groupId))
      .returning(SETTINGS_COLUMNS)
    if (!saved) throw new Error("Settings were not saved")
    return saved
  }

  private isVenue(venueId: string): SQL | undefined {
    return and(eq(venue.groupId, this.groupId), eq(venue.id, venueId))
  }

  private isDefaultVenue(): SQL | undefined {
    return and(eq(venue.groupId, this.groupId), eq(venue.isDefault, true))
  }
}

/** The changes of venues lock the same row, so both see the final state of each other. */
async function lockSettings(tx: Transaction, groupId: string): Promise<void> {
  const [locked] = await tx
    .select({ groupId: groupSettings.groupId })
    .from(groupSettings)
    .where(eq(groupSettings.groupId, groupId))
    .for("update")
  if (!locked) throw new Error("Group without settings")
}
