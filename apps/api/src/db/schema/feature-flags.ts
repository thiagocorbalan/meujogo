import {
  boolean,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core"
import { user } from "./auth.js"
import { group } from "./groups.js"

export const featureFlag = pgTable("feature_flag", {
  key: text().primaryKey(),
  description: text().notNull(),
  enabledByDefault: boolean().notNull().default(false),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
})

/** A line wins over the default of the flag, even when both have the same value. */
export const featureFlagOverride = pgTable(
  "feature_flag_override",
  {
    flagKey: text()
      .notNull()
      .references(() => featureFlag.key, { onDelete: "cascade" }),
    groupId: uuid()
      .notNull()
      .references(() => group.id),
    enabled: boolean().notNull(),
    updatedBy: text().references(() => user.id, { onDelete: "set null" }),
    updatedAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({
      name: "feature_flag_override_pk",
      columns: [table.flagKey, table.groupId],
    }),
  ]
)
