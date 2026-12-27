import { and, asc, eq, sql, type SQL } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import {
  isForeignKeyViolation,
  isLockTimeout,
} from "../../../db/postgres-error.js"
import { groupSettings, venue } from "../../../db/schema/index.js"
import type {
  GroupVenues,
  VenueRepository,
} from "../application/ports/venue-repository.js"
import {
  VenueHasSessionsError,
  VenuesBusyError,
} from "../domain/venue-errors.js"
import type { NewVenue, Venue, VenueChanges } from "../domain/venue.js"

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0]

const VENUE_COLUMNS = {
  id: venue.id,
  name: venue.name,
  address: venue.address,
  mapsUrl: venue.mapsUrl,
  vestSet: venue.vestSet,
  isDefault: venue.isDefault,
  archivedAt: venue.archivedAt,
}

export class DrizzleVenueRepository implements VenueRepository {
  constructor(private readonly db: Database) {}

  list(groupId: string): Promise<Venue[]> {
    return this.db
      .select(VENUE_COLUMNS)
      .from(venue)
      .where(eq(venue.groupId, groupId))
      .orderBy(asc(venue.name), asc(venue.id))
  }

  async change<Result>(
    groupId: string,
    work: (venues: GroupVenues) => Promise<Result>
  ): Promise<Result> {
    try {
      return await this.db.transaction(async (tx) => {
        // Whoever waits holds a connection that the other groups need.
        await tx.execute(sql`set local lock_timeout = '1s'`)
        const maxTeams = await lockMaxTeams(tx, groupId)
        return work(new DrizzleGroupVenues(tx, groupId, maxTeams))
      })
    } catch (error) {
      if (isLockTimeout(error)) throw new VenuesBusyError()
      throw error
    }
  }
}

class DrizzleGroupVenues implements GroupVenues {
  constructor(
    private readonly tx: Transaction,
    private readonly groupId: string,
    readonly maxTeams: number
  ) {}

  async hasDefault(): Promise<boolean> {
    const found = await this.tx
      .select({ id: venue.id })
      .from(venue)
      .where(this.isDefaultVenue())
      .limit(1)
    return found.length > 0
  }

  async find(venueId: string): Promise<Venue | null> {
    const [found] = await this.tx
      .select(VENUE_COLUMNS)
      .from(venue)
      .where(this.isVenue(venueId))
    return found ?? null
  }

  async create(input: NewVenue): Promise<Venue> {
    const [created] = await this.tx
      .insert(venue)
      .values({ ...input, groupId: this.groupId })
      .returning(VENUE_COLUMNS)
    if (!created) throw new Error("Venue was not created")
    return created
  }

  async update(venueId: string, changes: VenueChanges): Promise<Venue> {
    const [updated] = await this.tx
      .update(venue)
      .set(changes)
      .where(this.isVenue(venueId))
      .returning(VENUE_COLUMNS)
    if (!updated) throw new Error("Venue was not updated")
    return updated
  }

  async unmarkDefault(): Promise<void> {
    await this.tx
      .update(venue)
      .set({ isDefault: false })
      .where(this.isDefaultVenue())
  }

  async delete(venueId: string): Promise<void> {
    try {
      await this.tx.delete(venue).where(this.isVenue(venueId))
    } catch (error) {
      if (isForeignKeyViolation(error)) throw new VenueHasSessionsError()
      throw error
    }
  }

  private isVenue(venueId: string): SQL | undefined {
    return and(eq(venue.groupId, this.groupId), eq(venue.id, venueId))
  }

  private isDefaultVenue(): SQL | undefined {
    return and(eq(venue.groupId, this.groupId), eq(venue.isDefault, true))
  }
}

// The settings row always exists, even in a group without venues, so it is what serializes the changes.
async function lockMaxTeams(tx: Transaction, groupId: string): Promise<number> {
  const [settings] = await tx
    .select({ maxTeams: groupSettings.maxTeams })
    .from(groupSettings)
    .where(eq(groupSettings.groupId, groupId))
    .for("update")
  if (!settings) throw new Error("Group without settings")
  return settings.maxTeams
}
