import { sql } from "drizzle-orm"
import {
  boolean,
  check,
  doublePrecision,
  foreignKey,
  index,
  integer,
  pgTable,
  unique,
  uuid,
} from "drizzle-orm/pg-core"
import { gameSession } from "./game-sessions.js"
import { group } from "./groups.js"
import { player } from "./players.js"
import { team } from "./teams.js"
import { timestamps } from "./timestamps.js"

/** The place of each team when the session was closed. */
export const sessionStanding = pgTable(
  "session_standing",
  {
    id: uuid().primaryKey().defaultRandom(),
    groupId: uuid()
      .notNull()
      .references(() => group.id),
    sessionId: uuid().notNull(),
    teamId: uuid().notNull(),
    /** Tied teams share it. */
    position: integer().notNull(),
    points: integer().notNull(),
    wins: integer().notNull(),
    draws: integer().notNull(),
    losses: integer().notNull(),
    goalsFor: integer().notNull(),
    goalsAgainst: integer().notNull(),
    isChampion: boolean().notNull(),
    ...timestamps,
  },
  (table) => [
    unique("session_standing_session_id_team_id_unique").on(
      table.sessionId,
      table.teamId
    ),
    foreignKey({
      name: "session_standing_session_fk",
      columns: [table.groupId, table.sessionId],
      foreignColumns: [gameSession.groupId, gameSession.id],
    }),
    foreignKey({
      name: "session_standing_team_fk",
      columns: [table.groupId, table.sessionId, table.teamId],
      foreignColumns: [team.groupId, team.sessionId, team.id],
    }),
    check("session_standing_position_min", sql`${table.position} >= 1`),
    check(
      "session_standing_counts_min",
      sql`least(${table.points}, ${table.wins}, ${table.draws}, ${table.losses}, ${table.goalsFor}, ${table.goalsAgainst}) >= 0`
    ),
  ]
)

/** What the session did to the ELO of each player, applied once. */
export const sessionElo = pgTable(
  "session_elo",
  {
    id: uuid().primaryKey().defaultRandom(),
    groupId: uuid()
      .notNull()
      .references(() => group.id),
    sessionId: uuid().notNull(),
    playerId: uuid().notNull(),
    eloBefore: integer().notNull(),
    /** Not rounded. */
    delta: doublePrecision().notNull(),
    eloAfter: integer().notNull(),
    ...timestamps,
  },
  (table) => [
    unique("session_elo_session_id_player_id_unique").on(
      table.sessionId,
      table.playerId
    ),
    foreignKey({
      name: "session_elo_session_fk",
      columns: [table.groupId, table.sessionId],
      foreignColumns: [gameSession.groupId, gameSession.id],
    }),
    foreignKey({
      name: "session_elo_player_fk",
      columns: [table.groupId, table.playerId],
      foreignColumns: [player.groupId, player.id],
    }),
    index("session_elo_player_idx").on(table.groupId, table.playerId),
  ]
)
