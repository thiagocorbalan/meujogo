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
import { gameSession } from "./game-sessions.js"
import { group } from "./groups.js"
import { player } from "./players.js"
import { timestamps } from "./timestamps.js"

export const team = pgTable(
  "team",
  {
    id: uuid().primaryKey().defaultRandom(),
    groupId: uuid()
      .notNull()
      .references(() => group.id),
    sessionId: uuid().notNull(),
    name: text().notNull(),
    colorName: text().notNull(),
    colorHex: text().notNull(),
    position: integer().notNull(),
    /** How many had finished when the queue formed the team. Empty in a drawn one. */
    matchesBeforeCreation: integer(),
    ...timestamps,
  },
  (table) => [
    // Target of the foreign key that ties a player to a team of the same session.
    unique("team_group_id_session_id_id_unique").on(
      table.groupId,
      table.sessionId,
      table.id
    ),
    unique("team_session_id_color_hex_unique").on(
      table.sessionId,
      table.colorHex
    ),
    unique("team_session_id_position_unique").on(
      table.sessionId,
      table.position
    ),
    foreignKey({
      name: "team_session_fk",
      columns: [table.groupId, table.sessionId],
      foreignColumns: [gameSession.groupId, gameSession.id],
    }),
    check("team_color_hex_format", sql`${table.colorHex} ~ '^#[0-9A-F]{6}$'`),
    check(
      "team_matches_before_creation_min",
      sql`${table.matchesBeforeCreation} >= 0`
    ),
  ]
)

export const teamPlayer = pgTable(
  "team_player",
  {
    id: uuid().primaryKey().defaultRandom(),
    groupId: uuid()
      .notNull()
      .references(() => group.id),
    sessionId: uuid().notNull(),
    teamId: uuid().notNull(),
    playerId: uuid().notNull(),
    joinedAt: timestamp({ withTimezone: true }).notNull(),
    leftAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    foreignKey({
      name: "team_player_team_fk",
      columns: [table.groupId, table.sessionId, table.teamId],
      foreignColumns: [team.groupId, team.sessionId, team.id],
    }),
    foreignKey({
      name: "team_player_player_fk",
      columns: [table.groupId, table.playerId],
      foreignColumns: [player.groupId, player.id],
    }),
    uniqueIndex("team_player_single_open_idx")
      .on(table.sessionId, table.playerId)
      .where(sql`${table.leftAt} is null`),
    index("team_player_team_idx").on(
      table.groupId,
      table.sessionId,
      table.teamId
    ),
    index("team_player_player_idx").on(table.groupId, table.playerId),
  ]
)
