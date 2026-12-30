import { sql } from "drizzle-orm"
import {
  check,
  foreignKey,
  index,
  pgTable,
  unique,
  uuid,
} from "drizzle-orm/pg-core"
import { fieldSide } from "./enums.js"
import { gameSession } from "./game-sessions.js"
import { group } from "./groups.js"
import { player } from "./players.js"
import { team } from "./teams.js"
import { timestamps } from "./timestamps.js"

/** Who was chosen for each goal, of a side or of a team. */
export const sessionGoalkeeper = pgTable(
  "session_goalkeeper",
  {
    id: uuid().primaryKey().defaultRandom(),
    groupId: uuid()
      .notNull()
      .references(() => group.id),
    sessionId: uuid().notNull(),
    side: fieldSide(),
    teamId: uuid(),
    playerId: uuid().notNull(),
    /** Who takes the line when a field player goes to the goal. */
    replacementPlayerId: uuid(),
    ...timestamps,
  },
  (table) => [
    foreignKey({
      name: "session_goalkeeper_session_fk",
      columns: [table.groupId, table.sessionId],
      foreignColumns: [gameSession.groupId, gameSession.id],
    }),
    foreignKey({
      name: "session_goalkeeper_team_fk",
      columns: [table.groupId, table.sessionId, table.teamId],
      foreignColumns: [team.groupId, team.sessionId, team.id],
    }),
    foreignKey({
      name: "session_goalkeeper_player_fk",
      columns: [table.groupId, table.playerId],
      foreignColumns: [player.groupId, player.id],
    }),
    foreignKey({
      name: "session_goalkeeper_replacement_fk",
      columns: [table.groupId, table.replacementPlayerId],
      foreignColumns: [player.groupId, player.id],
    }),
    unique("session_goalkeeper_session_id_side_unique").on(
      table.sessionId,
      table.side
    ),
    unique("session_goalkeeper_session_id_team_id_unique").on(
      table.sessionId,
      table.teamId
    ),
    unique("session_goalkeeper_session_id_player_id_unique").on(
      table.sessionId,
      table.playerId
    ),
    index("session_goalkeeper_player_idx").on(table.groupId, table.playerId),
    index("session_goalkeeper_replacement_idx").on(
      table.groupId,
      table.replacementPlayerId
    ),
    check(
      "session_goalkeeper_side_or_team",
      sql`num_nonnulls(${table.side}, ${table.teamId}) = 1`
    ),
    check(
      "session_goalkeeper_replacement_is_another",
      sql`${table.replacementPlayerId} <> ${table.playerId}`
    ),
  ]
)
