import { sql } from "drizzle-orm"
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  unique,
  uuid,
} from "drizzle-orm/pg-core"
import { group, season } from "./groups.js"
import { player } from "./players.js"
import { timestamps } from "./timestamps.js"

/** The numbers of each player who had a match in the season, when it was closed. */
export const seasonSnapshot = pgTable(
  "season_snapshot",
  {
    id: uuid().primaryKey().defaultRandom(),
    groupId: uuid()
      .notNull()
      .references(() => group.id),
    seasonId: uuid().notNull(),
    playerId: uuid().notNull(),
    /** Tied players share it. Empty for who was not in the list without guests. */
    position: integer(),
    /** The same with the guests. Empty for who was inactive. */
    positionWithGuests: integer(),
    isChampion: boolean().notNull(),
    points: integer().notNull(),
    gamesPlayed: integer().notNull(),
    wins: integer().notNull(),
    draws: integer().notNull(),
    losses: integer().notNull(),
    goals: integer().notNull(),
    assists: integer().notNull(),
    elo: integer().notNull(),
    ...timestamps,
  },
  (table) => [
    unique("season_snapshot_season_id_player_id_unique").on(
      table.seasonId,
      table.playerId
    ),
    foreignKey({
      name: "season_snapshot_season_fk",
      columns: [table.groupId, table.seasonId],
      foreignColumns: [season.groupId, season.id],
    }),
    foreignKey({
      name: "season_snapshot_player_fk",
      columns: [table.groupId, table.playerId],
      foreignColumns: [player.groupId, player.id],
    }),
    index("season_snapshot_player_idx").on(table.groupId, table.playerId),
    check("season_snapshot_position_min", sql`${table.position} >= 1`),
    check(
      "season_snapshot_position_with_guests_min",
      sql`${table.positionWithGuests} >= 1`
    ),
    check(
      "season_snapshot_listed_with_guests",
      sql`${table.position} is null or ${table.positionWithGuests} is not null`
    ),
    // A plain comparison with an empty position would be null, which a check accepts.
    check(
      "season_snapshot_champion_first",
      sql`not ${table.isChampion} or ${table.position} is not distinct from 1`
    ),
    check(
      "season_snapshot_counts_min",
      sql`least(${table.points}, ${table.gamesPlayed}, ${table.wins}, ${table.draws}, ${table.losses}, ${table.goals}, ${table.assists}) >= 0`
    ),
  ]
)
