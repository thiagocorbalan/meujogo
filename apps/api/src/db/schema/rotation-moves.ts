import { sql } from "drizzle-orm"
import {
  check,
  foreignKey,
  index,
  pgTable,
  unique,
  uuid,
} from "drizzle-orm/pg-core"
import { group } from "./groups.js"
import { match } from "./matches.js"
import { player } from "./players.js"
import { team } from "./teams.js"
import { timestamps } from "./timestamps.js"

/** Who took the place of whom in a team after a match. */
export const rotationMove = pgTable(
  "rotation_move",
  {
    id: uuid().primaryKey().defaultRandom(),
    groupId: uuid()
      .notNull()
      .references(() => group.id),
    sessionId: uuid().notNull(),
    matchId: uuid().notNull(),
    teamId: uuid().notNull(),
    playerInId: uuid().notNull(),
    playerOutId: uuid().notNull(),
    ...timestamps,
  },
  (table) => [
    unique("rotation_move_match_id_player_in_id_unique").on(
      table.matchId,
      table.playerInId
    ),
    unique("rotation_move_match_id_player_out_id_unique").on(
      table.matchId,
      table.playerOutId
    ),
    foreignKey({
      name: "rotation_move_match_fk",
      columns: [table.groupId, table.sessionId, table.matchId],
      foreignColumns: [match.groupId, match.sessionId, match.id],
    }),
    foreignKey({
      name: "rotation_move_team_fk",
      columns: [table.groupId, table.sessionId, table.teamId],
      foreignColumns: [team.groupId, team.sessionId, team.id],
    }),
    foreignKey({
      name: "rotation_move_player_in_fk",
      columns: [table.groupId, table.playerInId],
      foreignColumns: [player.groupId, player.id],
    }),
    foreignKey({
      name: "rotation_move_player_out_fk",
      columns: [table.groupId, table.playerOutId],
      foreignColumns: [player.groupId, player.id],
    }),
    index("rotation_move_player_in_idx").on(table.groupId, table.playerInId),
    index("rotation_move_player_out_idx").on(table.groupId, table.playerOutId),
    check(
      "rotation_move_players_are_different",
      sql`${table.playerInId} <> ${table.playerOutId}`
    ),
  ]
)
