import { sql } from "drizzle-orm"
import {
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core"
import { user } from "./auth.js"
import { group, groupMember } from "./groups.js"

export const groupRules = pgTable(
  "group_rules",
  {
    groupId: uuid()
      .primaryKey()
      .references(() => group.id),
    contentMd: text().notNull(),
    version: integer().notNull(),
    updatedBy: text().references(() => user.id, { onDelete: "set null" }),
    updatedAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    index("group_rules_updated_by_idx").on(table.updatedBy),
    check("group_rules_version_positive", sql`${table.version} >= 1`),
    check(
      "group_rules_content_md_length",
      sql`char_length(${table.contentMd}) <= 20000`
    ),
  ]
)

export const rulesAck = pgTable(
  "rules_ack",
  {
    groupId: uuid()
      .notNull()
      .references(() => group.id),
    memberId: uuid().notNull(),
    version: integer().notNull(),
    acceptedAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({
      name: "rules_ack_pk",
      columns: [table.memberId, table.version],
    }),
    foreignKey({
      name: "rules_ack_member_fk",
      columns: [table.groupId, table.memberId],
      foreignColumns: [groupMember.groupId, groupMember.id],
    }).onDelete("cascade"),
    check("rules_ack_version_positive", sql`${table.version} >= 1`),
  ]
)
