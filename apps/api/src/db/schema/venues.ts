import type { Vest } from "@meujogo/shared"
import { sql } from "drizzle-orm"
import {
  boolean,
  check,
  doublePrecision,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"
import { group } from "./groups.js"
import { timestamps } from "./timestamps.js"

export const venue = pgTable(
  "venue",
  {
    id: uuid().primaryKey().defaultRandom(),
    groupId: uuid()
      .notNull()
      .references(() => group.id),
    name: text(),
    address: text(),
    lat: doublePrecision(),
    lng: doublePrecision(),
    mapsUrl: text(),
    vestSet: jsonb().$type<Vest[]>().notNull(),
    isDefault: boolean().notNull(),
    archivedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("venue_single_default_idx")
      .on(table.groupId)
      .where(sql`${table.isDefault}`),
    index("venue_group_id_idx").on(table.groupId),
    check(
      "venue_default_not_archived",
      sql`not ${table.isDefault} or ${table.archivedAt} is null`
    ),
  ]
)
