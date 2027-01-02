import { sql } from "drizzle-orm"
import {
  boolean,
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
  type PgTableExtraConfigValue,
} from "drizzle-orm/pg-core"
import { user } from "./auth.js"
import {
  drawMode,
  gameSessionStatus,
  goalkeeperMode,
  leftoverPolicy,
  matchFormat,
  rotationMode,
} from "./enums.js"
import { group, season } from "./groups.js"
import { team } from "./teams.js"
import { timestamps } from "./timestamps.js"
import { venue } from "./venues.js"

export const SESSION_START_KEY = "game_session_starts_at_idx"
export const SESSION_IN_PROGRESS_KEY = "game_session_single_in_progress_idx"

export const gameSession = pgTable(
  "game_session",
  {
    id: uuid().primaryKey().defaultRandom(),
    groupId: uuid()
      .notNull()
      .references(() => group.id),
    seasonId: uuid().notNull(),
    venueId: uuid().notNull(),
    startsAt: timestamp({ withTimezone: true }).notNull(),
    status: gameSessionStatus().notNull(),
    matchFormat: matchFormat().notNull().default("short"),
    plannedMatches: integer().notNull(),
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
    /** The teams of the first match, from the setup on. */
    firstTeamAId: uuid(),
    firstTeamBId: uuid(),
    canceledAt: timestamp({ withTimezone: true }),
    closedAt: timestamp({ withTimezone: true }),
    /** Of a private image. */
    championPhotoKey: text(),
    voidedAt: timestamp({ withTimezone: true }),
    voidedBy: text().references(() => user.id, { onDelete: "set null" }),
    ...timestamps,
  },
  // The session and its teams point to each other, and TypeScript infers neither alone.
  (table): PgTableExtraConfigValue[] => [
    // Target of the foreign keys that tie a row to a session of its own group.
    unique("game_session_group_id_id_unique").on(table.groupId, table.id),
    foreignKey({
      name: "game_session_season_fk",
      columns: [table.groupId, table.seasonId],
      foreignColumns: [season.groupId, season.id],
    }),
    foreignKey({
      name: "game_session_venue_fk",
      columns: [table.groupId, table.venueId],
      foreignColumns: [venue.groupId, venue.id],
    }),
    foreignKey({
      name: "game_session_first_team_a_fk",
      columns: [table.groupId, table.id, table.firstTeamAId],
      foreignColumns: [team.groupId, team.sessionId, team.id],
    }),
    foreignKey({
      name: "game_session_first_team_b_fk",
      columns: [table.groupId, table.id, table.firstTeamBId],
      foreignColumns: [team.groupId, team.sessionId, team.id],
    }),
    uniqueIndex(SESSION_START_KEY)
      .on(table.groupId, table.startsAt)
      .where(sql`${table.status} <> 'canceled'`),
    uniqueIndex(SESSION_IN_PROGRESS_KEY)
      .on(table.groupId)
      .where(sql`${table.status} = 'in_progress'`),
    index("game_session_voided_by_idx").on(table.voidedBy),
    check(
      "game_session_planned_matches_min",
      sql`${table.plannedMatches} >= 1`
    ),
    check(
      "game_session_champion_photo_closed",
      sql`${table.championPhotoKey} is null or ${table.status} = 'closed'`
    ),
    check(
      "game_session_single_match",
      sql`${table.matchFormat} <> 'single' or ${table.plannedMatches} = 1`
    ),
    check(
      "game_session_first_teams",
      sql`(${table.firstTeamAId} is null) = (${table.firstTeamBId} is null) and ${table.firstTeamAId} <> ${table.firstTeamBId}`
    ),
  ]
)
