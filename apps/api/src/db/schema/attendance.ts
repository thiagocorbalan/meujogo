import { sql } from "drizzle-orm"
import {
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"
import { user } from "./auth.js"
import { attendanceStatus } from "./enums.js"
import { gameSession } from "./game-sessions.js"
import { group } from "./groups.js"
import { player } from "./players.js"
import { timestamps } from "./timestamps.js"

/** Who has not answered has no row. */
export const attendance = pgTable(
  "attendance",
  {
    id: uuid().primaryKey().defaultRandom(),
    groupId: uuid()
      .notNull()
      .references(() => group.id),
    sessionId: uuid().notNull(),
    playerId: uuid().notNull(),
    status: attendanceStatus().notNull(),
    /** Only its order matters: who leaves the queue leaves a gap. */
    queuePosition: integer(),
    updatedBy: text().references(() => user.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (table) => [
    unique("attendance_session_id_player_id_unique").on(
      table.sessionId,
      table.playerId
    ),
    foreignKey({
      name: "attendance_session_fk",
      columns: [table.groupId, table.sessionId],
      foreignColumns: [gameSession.groupId, gameSession.id],
    }),
    foreignKey({
      name: "attendance_player_fk",
      columns: [table.groupId, table.playerId],
      foreignColumns: [player.groupId, player.id],
    }),
    uniqueIndex("attendance_queue_position_idx")
      .on(table.sessionId, table.queuePosition)
      .where(sql`${table.queuePosition} is not null`),
    index("attendance_player_idx").on(table.groupId, table.playerId),
    index("attendance_updated_by_idx").on(table.updatedBy),
    check(
      "attendance_only_queued_has_position",
      sql`(${table.status} = 'queued') = (${table.queuePosition} is not null)`
    ),
    check("attendance_queue_position_min", sql`${table.queuePosition} >= 1`),
  ]
)

export const playerInjury = pgTable(
  "player_injury",
  {
    id: uuid().primaryKey().defaultRandom(),
    groupId: uuid()
      .notNull()
      .references(() => group.id),
    playerId: uuid().notNull(),
    /** Empty when the injury did not come from a session. */
    sessionId: uuid(),
    injuredAt: timestamp({ withTimezone: true }).notNull(),
    releasedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    foreignKey({
      name: "player_injury_player_fk",
      columns: [table.groupId, table.playerId],
      foreignColumns: [player.groupId, player.id],
    }),
    foreignKey({
      name: "player_injury_session_fk",
      columns: [table.groupId, table.sessionId],
      foreignColumns: [gameSession.groupId, gameSession.id],
    }),
    uniqueIndex("player_injury_single_open_idx")
      .on(table.playerId)
      .where(sql`${table.releasedAt} is null`),
    index("player_injury_player_idx").on(table.groupId, table.playerId),
  ]
)
