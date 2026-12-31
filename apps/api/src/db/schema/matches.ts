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
import { matchRole, matchStatus } from "./enums.js"
import { gameSession } from "./game-sessions.js"
import { group } from "./groups.js"
import { player } from "./players.js"
import { team } from "./teams.js"
import { timestamps } from "./timestamps.js"

export const OPEN_MATCH_KEY = "match_single_open_idx"
export const MATCH_NUMBER_KEY = "match_session_id_number_unique"

export const match = pgTable(
  "match",
  {
    id: uuid().primaryKey().defaultRandom(),
    groupId: uuid()
      .notNull()
      .references(() => group.id),
    sessionId: uuid().notNull(),
    /** From 1, in the order of the session. */
    number: integer().notNull(),
    teamAId: uuid().notNull(),
    teamBId: uuid().notNull(),
    status: matchStatus().notNull(),
    startedAt: timestamp({ withTimezone: true }).notNull(),
    endedAt: timestamp({ withTimezone: true }),
    /** Who was chosen to stay after a draw. */
    advancingTeamId: uuid(),
    /** After a draw, the team that receives the queue. */
    queueTeamId: uuid(),
    endedBy: text().references(() => user.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (table) => [
    // Targets of the foreign keys that tie a row to a match of its own group and session.
    unique("match_group_id_id_unique").on(table.groupId, table.id),
    unique("match_group_id_session_id_id_unique").on(
      table.groupId,
      table.sessionId,
      table.id
    ),
    unique(MATCH_NUMBER_KEY).on(table.sessionId, table.number),
    foreignKey({
      name: "match_session_fk",
      columns: [table.groupId, table.sessionId],
      foreignColumns: [gameSession.groupId, gameSession.id],
    }),
    foreignKey({
      name: "match_team_a_fk",
      columns: [table.groupId, table.sessionId, table.teamAId],
      foreignColumns: [team.groupId, team.sessionId, team.id],
    }),
    foreignKey({
      name: "match_team_b_fk",
      columns: [table.groupId, table.sessionId, table.teamBId],
      foreignColumns: [team.groupId, team.sessionId, team.id],
    }),
    uniqueIndex(OPEN_MATCH_KEY)
      .on(table.sessionId)
      .where(sql`${table.status} <> 'finished'`),
    index("match_ended_by_idx").on(table.endedBy),
    check("match_number_min", sql`${table.number} >= 1`),
    check("match_different_teams", sql`${table.teamAId} <> ${table.teamBId}`),
    check(
      "match_advancing_team_played",
      sql`${table.advancingTeamId} in (${table.teamAId}, ${table.teamBId})`
    ),
    check(
      "match_queue_team_played",
      sql`${table.queueTeamId} in (${table.teamAId}, ${table.teamBId})`
    ),
    check(
      "match_only_in_progress_has_no_end",
      sql`(${table.status} = 'in_progress') = (${table.endedAt} is null)`
    ),
    check(
      "match_ends_after_start",
      sql`${table.endedAt} >= ${table.startedAt}`
    ),
    check(
      "match_ended_by_has_end",
      sql`${table.endedBy} is null or ${table.endedAt} is not null`
    ),
  ]
)

export const matchPause = pgTable(
  "match_pause",
  {
    id: uuid().primaryKey().defaultRandom(),
    groupId: uuid()
      .notNull()
      .references(() => group.id),
    matchId: uuid().notNull(),
    clientEventId: uuid().notNull(),
    pausedAt: timestamp({ withTimezone: true }).notNull(),
    resumedAt: timestamp({ withTimezone: true }),
    /** By the clock of the server. `resumedAt` is what the device counted. */
    resumeReceivedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    unique("match_pause_match_id_client_event_id_unique").on(
      table.matchId,
      table.clientEventId
    ),
    foreignKey({
      name: "match_pause_match_fk",
      columns: [table.groupId, table.matchId],
      foreignColumns: [match.groupId, match.id],
    }),
    uniqueIndex("match_pause_single_open_idx")
      .on(table.matchId)
      .where(sql`${table.resumedAt} is null`),
    check(
      "match_pause_resumes_after_pause",
      sql`${table.resumedAt} >= ${table.pausedAt}`
    ),
    check(
      "match_pause_resume_has_arrival",
      sql`(${table.resumedAt} is null) = (${table.resumeReceivedAt} is null)`
    ),
    check(
      "match_pause_arrives_after_resume",
      sql`${table.resumeReceivedAt} >= ${table.resumedAt}`
    ),
  ]
)

/** Who leaves and comes back has more than one row in the same match. */
export const matchPlayer = pgTable(
  "match_player",
  {
    id: uuid().primaryKey().defaultRandom(),
    groupId: uuid()
      .notNull()
      .references(() => group.id),
    sessionId: uuid().notNull(),
    matchId: uuid().notNull(),
    teamId: uuid().notNull(),
    playerId: uuid().notNull(),
    role: matchRole().notNull(),
    /** In seconds of played time, as when the player left. */
    enteredAtS: integer().notNull(),
    leftAtS: integer(),
    ...timestamps,
  },
  (table) => [
    foreignKey({
      name: "match_player_match_fk",
      columns: [table.groupId, table.sessionId, table.matchId],
      foreignColumns: [match.groupId, match.sessionId, match.id],
    }),
    foreignKey({
      name: "match_player_team_fk",
      columns: [table.groupId, table.sessionId, table.teamId],
      foreignColumns: [team.groupId, team.sessionId, team.id],
    }),
    foreignKey({
      name: "match_player_player_fk",
      columns: [table.groupId, table.playerId],
      foreignColumns: [player.groupId, player.id],
    }),
    uniqueIndex("match_player_single_open_idx")
      .on(table.matchId, table.playerId)
      .where(sql`${table.leftAtS} is null`),
    index("match_player_match_idx").on(
      table.groupId,
      table.sessionId,
      table.matchId
    ),
    index("match_player_player_idx").on(table.groupId, table.playerId),
    check("match_player_entered_at_min", sql`${table.enteredAtS} >= 0`),
    check(
      "match_player_leaves_after_entering",
      sql`${table.leftAtS} >= ${table.enteredAtS}`
    ),
  ]
)
