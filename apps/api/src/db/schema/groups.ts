import { sql } from "drizzle-orm"
import {
  boolean,
  check,
  date,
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
import {
  drawMode,
  goalkeeperMode,
  groupPlan,
  groupRole,
  leftoverPolicy,
  memberStatus,
  playerPosition,
  rotationMode,
  seasonStatus,
} from "./enums.js"
import { player } from "./players.js"
import { timestamps } from "./timestamps.js"

export const REQUESTED_PLAYER_KEY = "group_member_requested_player_fk"

export const group = pgTable(
  "group",
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    slug: text().notNull().unique(),
    emblemKey: text(),
    accentColor: text(),
    plan: groupPlan().notNull(),
    showAds: boolean().notNull(),
    historyMonths: integer(),
    maxPlayers: integer(),
    suspendedAt: timestamp({ withTimezone: true }),
    closedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    check(
      "group_accent_color_format",
      sql`${table.accentColor} ~ '^#[0-9A-F]{6}$'`
    ),
  ]
)

/** The addresses that a group has left, which no other group can use. */
export const groupSlugHistory = pgTable(
  "group_slug_history",
  {
    slug: text().primaryKey(),
    groupId: uuid()
      .notNull()
      .references(() => group.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("group_slug_history_group_id_idx").on(table.groupId)]
)

export const groupMember = pgTable(
  "group_member",
  {
    id: uuid().primaryKey().defaultRandom(),
    groupId: uuid()
      .notNull()
      .references(() => group.id),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: groupRole().notNull(),
    status: memberStatus().notNull(),
    rulesSeenVersion: integer(),
    requestedPlayerId: uuid(),
    requestedName: text(),
    requestedPosition: playerPosition(),
    ...timestamps,
  },
  (table) => [
    unique("group_member_group_id_user_id_unique").on(
      table.groupId,
      table.userId
    ),
    // Target of the foreign keys that tie a member to its own group.
    unique("group_member_group_id_id_unique").on(table.groupId, table.id),
    uniqueIndex("group_member_single_owner_idx")
      .on(table.groupId)
      .where(sql`${table.role} = 'owner'`),
    index("group_member_user_id_idx").on(table.userId),
    foreignKey({
      name: REQUESTED_PLAYER_KEY,
      columns: [table.groupId, table.requestedPlayerId],
      foreignColumns: [player.groupId, player.id],
    }),
    // Partial, so that answering a request does not lock its row against the foreign keys.
    uniqueIndex("group_member_requested_player_idx")
      .on(table.requestedPlayerId)
      .where(sql`${table.requestedPlayerId} is not null`),
    check(
      "group_member_requested_choice",
      sql`case
        when ${table.status} <> 'pending'
          then num_nonnulls(${table.requestedPlayerId}, ${table.requestedName}, ${table.requestedPosition}) = 0
        when ${table.requestedPlayerId} is null
          then num_nonnulls(${table.requestedName}, ${table.requestedPosition}) = 2
        else num_nonnulls(${table.requestedName}, ${table.requestedPosition}) = 0
      end`
    ),
  ]
)

export const groupSettings = pgTable(
  "group_settings",
  {
    groupId: uuid()
      .primaryKey()
      .references(() => group.id),
    fieldPlayersPerTeam: integer().notNull(),
    maxTeams: integer().notNull(),
    sessionDurationMin: integer().notNull(),
    matchDurationMin: integer().notNull(),
    changeoverEnabled: boolean().notNull(),
    changeoverMin: integer().notNull(),
    goalkeeperMode: goalkeeperMode().notNull(),
    rotationMode: rotationMode().notNull(),
    leftoverPolicy: leftoverPolicy().notNull(),
    assistsEnabled: boolean().notNull(),
    drawMode: drawMode().notNull(),
    eloKFactor: integer().notNull(),
    initialElo: integer().notNull(),
    requiresApproval: boolean().notNull(),
    ...timestamps,
  },
  (table) => [
    check(
      "group_settings_field_players_per_team_range",
      sql`${table.fieldPlayersPerTeam} between 3 and 11`
    ),
    check(
      "group_settings_max_teams_range",
      sql`${table.maxTeams} between 2 and 6`
    ),
    check(
      "group_settings_session_duration_min_range",
      sql`${table.sessionDurationMin} between 20 and 300`
    ),
    check(
      "group_settings_match_duration_min_range",
      sql`${table.matchDurationMin} between 3 and 60`
    ),
    check(
      "group_settings_changeover_min_range",
      sql`${table.changeoverMin} between 0 and 10`
    ),
    check(
      "group_settings_elo_k_factor_range",
      sql`${table.eloKFactor} between 8 and 64`
    ),
  ]
)

export const season = pgTable(
  "season",
  {
    id: uuid().primaryKey().defaultRandom(),
    groupId: uuid()
      .notNull()
      .references(() => group.id),
    name: text().notNull(),
    startsOn: date({ mode: "string" }).notNull(),
    endsOn: date({ mode: "string" }),
    status: seasonStatus().notNull(),
    ...timestamps,
  },
  (table) => [
    // Target of the foreign key that ties a session to a season of its own group.
    unique("season_group_id_id_unique").on(table.groupId, table.id),
    uniqueIndex("season_single_open_idx")
      .on(table.groupId)
      .where(sql`${table.status} = 'open'`),
  ]
)
