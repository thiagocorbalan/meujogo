import {
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core"
import type { AdminAuditData } from "../../kernel/admin-audit.js"
import { user } from "./auth.js"

/** Insert only: a trigger refuses update, delete and truncate. */
export const adminAuditLog = pgTable(
  "admin_audit_log",
  {
    id: uuid().primaryKey().defaultRandom(),
    actorId: text()
      .notNull()
      .references(() => user.id),
    action: text().notNull(),
    // No foreign key: the line outlives its target.
    targetType: text().notNull(),
    targetId: text().notNull(),
    reason: text(),
    data: jsonb().$type<AdminAuditData>().notNull(),
    ip: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("admin_audit_log_actor_id_idx").on(table.actorId),
    index("admin_audit_log_target_created_at_idx").on(
      table.targetType,
      table.targetId,
      table.createdAt
    ),
  ]
)
