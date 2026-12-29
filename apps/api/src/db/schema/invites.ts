import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core"
import { user } from "./auth.js"
import { group } from "./groups.js"

export const invite = pgTable(
  "invite",
  {
    groupId: uuid()
      .primaryKey()
      .references(() => group.id),
    // Readable, because the admin copies the same link again.
    token: text().notNull().unique(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdBy: text().references(() => user.id, { onDelete: "set null" }),
  },
  (table) => [index("invite_created_by_idx").on(table.createdBy)]
)
