import { sql } from "drizzle-orm"
import {
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core"
import { user } from "./auth.js"
import { group } from "./groups.js"

export const groupAuditLog = pgTable(
  "group_audit_log",
  {
    id: uuid().primaryKey().defaultRandom(),
    groupId: uuid()
      .notNull()
      .references(() => group.id),
    actorId: text().references(() => user.id, { onDelete: "set null" }),
    action: text().notNull(),
    // No foreign key: the line outlives its target.
    targetId: uuid().notNull(),
    data: jsonb().$type<Readonly<Record<string, unknown>>>().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("group_audit_log_group_id_created_at_idx").on(
      table.groupId,
      table.createdAt
    ),
    // Deleting an account erases it from the lines, as the author and in `data`.
    index("group_audit_log_actor_id_idx").on(table.actorId),
    index("group_audit_log_data_user_id_idx").on(
      sql`(${table.data} ->> 'userId')`
    ),
  ]
)
