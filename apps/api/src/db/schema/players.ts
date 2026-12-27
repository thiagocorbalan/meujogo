import { sql } from "drizzle-orm"
import {
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core"
import { user } from "./auth.js"
import {
  playerFieldPosition,
  playerPace,
  playerPosition,
  playerSkill,
  playerStatus,
  playerType,
} from "./enums.js"
import { group } from "./groups.js"
import { timestamps } from "./timestamps.js"

export const player = pgTable(
  "player",
  {
    id: uuid().primaryKey().defaultRandom(),
    groupId: uuid()
      .notNull()
      .references(() => group.id),
    userId: text().references(() => user.id, { onDelete: "set null" }),
    name: text().notNull(),
    nickname: text(),
    position: playerPosition().notNull(),
    type: playerType().notNull(),
    status: playerStatus().notNull(),
    elo: integer().notNull(),
    skill: playerSkill().notNull(),
    fieldPosition: playerFieldPosition().notNull(),
    pace: playerPace().notNull(),
    attributesRatedAt: timestamp({ withTimezone: true }),
    avatarKey: text(),
    removedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    unique("player_group_id_user_id_unique").on(table.groupId, table.userId),
    // Target of the foreign key that ties a join request to a player of its own group.
    unique("player_group_id_id_unique").on(table.groupId, table.id),
    index("player_group_id_status_idx").on(table.groupId, table.status),
    index("player_user_id_idx").on(table.userId),
    check(
      "player_removed_is_empty",
      sql`${table.removedAt} is null or (num_nonnulls(${table.userId}, ${table.nickname}, ${table.avatarKey}) = 0 and ${table.status} = 'inactive')`
    ),
  ]
)
