import { and, asc, eq, sql } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import { isLockTimeout } from "../../../db/postgres-error.js"
import {
  featureFlag,
  featureFlagOverride,
  group,
} from "../../../db/schema/index.js"
import type {
  FlagRepository,
  OverrideChange,
  OverrideRef,
} from "../application/ports/flag-repository.js"
import { FlagsBusyError } from "../domain/flag-errors.js"
import type { Flag, FlagOverride, NewFlag } from "../domain/flag.js"

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0]
type Reader = Pick<Database, "select">
type FlagColumns = Omit<Flag, "overrides">

const FLAG_COLUMNS = {
  key: featureFlag.key,
  description: featureFlag.description,
  enabledByDefault: featureFlag.enabledByDefault,
  createdAt: featureFlag.createdAt,
}

const OVERRIDE_COLUMNS = {
  enabled: featureFlagOverride.enabled,
  updatedBy: featureFlagOverride.updatedBy,
  updatedAt: featureFlagOverride.updatedAt,
}

export class DrizzleFlagRepository implements FlagRepository {
  constructor(private readonly db: Database) {}

  list(): Promise<Flag[]> {
    return readFlags(this.db)
  }

  async exists(key: string): Promise<boolean> {
    const found = await this.db
      .select({ key: featureFlag.key })
      .from(featureFlag)
      .where(eq(featureFlag.key, key))
    return found.length > 0
  }

  create({ key, description }: NewFlag): Promise<Flag | null> {
    return this.inTurn(async (tx) => {
      const [created] = await tx
        .insert(featureFlag)
        .values({ key, description })
        .onConflictDoNothing()
        .returning(FLAG_COLUMNS)
      return created ? { ...created, overrides: [] } : null
    })
  }

  changeDefault(
    key: string,
    enabledByDefault: boolean
  ): Promise<{ flag: Flag; previous: boolean } | null> {
    return this.inTurn(async (tx) => {
      const locked = await lockFlag(tx, key)
      if (!locked) return null
      await tx
        .update(featureFlag)
        .set({ enabledByDefault })
        .where(eq(featureFlag.key, key))
      const [flag] = await readFlags(tx, key)
      if (!flag) throw new Error("Locked flag is gone")
      return { flag, previous: locked.enabledByDefault }
    })
  }

  remove(key: string): Promise<{ previous: boolean } | null> {
    return this.inTurn(async (tx) => {
      const [removed] = await tx
        .delete(featureFlag)
        .where(eq(featureFlag.key, key))
        .returning({ previous: featureFlag.enabledByDefault })
      return removed ?? null
    })
  }

  setOverride({ key, groupId, enabled, updatedBy }: OverrideChange): Promise<{
    override: FlagOverride
    previous: boolean | null
  } | null> {
    return this.inTurn(async (tx) => {
      if (!(await lockFlag(tx, key))) return null
      const [target] = await tx
        .select({ id: group.id, name: group.name })
        .from(group)
        .where(eq(group.id, groupId))
        .for("key share")
      if (!target) return null
      const [before] = await tx
        .select({ enabled: featureFlagOverride.enabled })
        .from(featureFlagOverride)
        .where(isOverride({ key, groupId }))
      // now() is when the transaction began, before it waited for another change.
      const change = { enabled, updatedBy, updatedAt: sql`clock_timestamp()` }
      const [saved] = await tx
        .insert(featureFlagOverride)
        .values({ flagKey: key, groupId, ...change })
        .onConflictDoUpdate({
          target: [featureFlagOverride.flagKey, featureFlagOverride.groupId],
          set: change,
        })
        .returning(OVERRIDE_COLUMNS)
      if (!saved) throw new Error("Flag exception was not saved")
      return {
        override: { group: target, ...saved },
        previous: before?.enabled ?? null,
      }
    })
  }

  removeOverride(target: OverrideRef): Promise<{ previous: boolean } | null> {
    return this.inTurn(async (tx) => {
      if (!(await lockFlag(tx, target.key))) return null
      const [removed] = await tx
        .delete(featureFlagOverride)
        .where(isOverride(target))
        .returning({ previous: featureFlagOverride.enabled })
      return removed ?? null
    })
  }

  private async inTurn<Result>(
    work: (tx: Transaction) => Promise<Result>
  ): Promise<Result> {
    try {
      return await this.db.transaction(async (tx) => {
        // Whoever waits holds a connection that the other requests need.
        await tx.execute(sql`set local lock_timeout = '1s'`)
        return work(tx)
      })
    } catch (error) {
      if (isLockTimeout(error)) throw new FlagsBusyError()
      throw error
    }
  }
}

/** Makes the changes of a flag take turns, so that each one knows the value before it. */
async function lockFlag(
  tx: Reader,
  key: string
): Promise<{ enabledByDefault: boolean } | null> {
  const [locked] = await tx
    .select({ enabledByDefault: featureFlag.enabledByDefault })
    .from(featureFlag)
    .where(eq(featureFlag.key, key))
    .for("no key update")
  return locked ?? null
}

/** Every flag, or only the one with the key. */
async function readFlags(db: Reader, key?: string): Promise<Flag[]> {
  const rows = await db
    .select({
      flag: FLAG_COLUMNS,
      override: OVERRIDE_COLUMNS,
      group: { id: group.id, name: group.name },
    })
    .from(featureFlag)
    .leftJoin(
      featureFlagOverride,
      eq(featureFlagOverride.flagKey, featureFlag.key)
    )
    .leftJoin(group, eq(group.id, featureFlagOverride.groupId))
    .where(key === undefined ? undefined : eq(featureFlag.key, key))
    .orderBy(asc(featureFlag.key), asc(group.name), asc(group.id))
  return gatherOverrides(rows)
}

function gatherOverrides(
  rows: readonly {
    flag: FlagColumns
    override: Omit<FlagOverride, "group"> | null
    group: FlagOverride["group"] | null
  }[]
): Flag[] {
  const flags = new Map<string, Flag & { overrides: FlagOverride[] }>()
  for (const { flag, override, group } of rows) {
    const gathered = flags.get(flag.key) ?? { ...flag, overrides: [] }
    if (override && group) gathered.overrides.push({ group, ...override })
    flags.set(flag.key, gathered)
  }
  return [...flags.values()]
}

function isOverride({ key, groupId }: OverrideRef) {
  return and(
    eq(featureFlagOverride.flagKey, key),
    eq(featureFlagOverride.groupId, groupId)
  )
}
