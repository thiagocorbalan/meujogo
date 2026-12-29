import { sql } from "drizzle-orm"
import { check, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core"
import { user } from "./auth.js"

/** Only the accounts whose limit is not the default have a line. */
export const accountLimit = pgTable(
  "account_limit",
  {
    userId: text()
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    maxGroupsOwned: integer().notNull(),
  },
  (table) => [
    check(
      "account_limit_max_groups_owned_not_negative",
      sql`${table.maxGroupsOwned} >= 0`
    ),
  ]
)

export const proWaitlist = pgTable("pro_waitlist", {
  userId: text()
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
})
