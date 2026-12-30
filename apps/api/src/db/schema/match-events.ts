import { sql } from "drizzle-orm"
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core"
import { user } from "./auth.js"
import { matchEventType } from "./enums.js"
import { group } from "./groups.js"
import { match } from "./matches.js"
import { player } from "./players.js"
import { team } from "./teams.js"
import { timestamps } from "./timestamps.js"

/** The score is never saved: it always comes from the events that were not voided. */
export const matchEvent = pgTable(
  "match_event",
  {
    id: uuid().primaryKey().defaultRandom(),
    groupId: uuid()
      .notNull()
      .references(() => group.id),
    sessionId: uuid().notNull(),
    matchId: uuid().notNull(),
    clientEventId: uuid().notNull(),
    type: matchEventType().notNull(),
    /** In seconds of played time. */
    minuteS: integer(),
    /** Of who did it, also in an own goal. */
    teamId: uuid().notNull(),
    playerId: uuid(),
    /** Who assisted a goal, or the goalkeeper who saved a penalty. */
    relatedPlayerId: uuid(),
    /** What only that type has. */
    payload: jsonb().$type<Readonly<Record<string, unknown>>>().notNull(),
    createdBy: text().references(() => user.id, { onDelete: "set null" }),
    voidedAt: timestamp({ withTimezone: true }),
    voidedBy: text().references(() => user.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (table) => [
    unique("match_event_match_id_client_event_id_unique").on(
      table.matchId,
      table.clientEventId
    ),
    foreignKey({
      name: "match_event_match_fk",
      columns: [table.groupId, table.sessionId, table.matchId],
      foreignColumns: [match.groupId, match.sessionId, match.id],
    }),
    foreignKey({
      name: "match_event_team_fk",
      columns: [table.groupId, table.sessionId, table.teamId],
      foreignColumns: [team.groupId, team.sessionId, team.id],
    }),
    foreignKey({
      name: "match_event_player_fk",
      columns: [table.groupId, table.playerId],
      foreignColumns: [player.groupId, player.id],
    }),
    foreignKey({
      name: "match_event_related_player_fk",
      columns: [table.groupId, table.relatedPlayerId],
      foreignColumns: [player.groupId, player.id],
    }),
    index("match_event_match_idx").on(table.matchId, table.minuteS),
    index("match_event_session_idx").on(table.groupId, table.sessionId),
    index("match_event_player_idx").on(table.groupId, table.playerId),
    index("match_event_created_by_idx").on(table.createdBy),
    index("match_event_voided_by_idx").on(table.voidedBy),
    check("match_event_minute_min", sql`${table.minuteS} >= 0`),
    check(
      "match_event_related_player_is_another",
      sql`${table.relatedPlayerId} <> ${table.playerId}`
    ),
    check(
      "match_event_voided_by_has_date",
      sql`${table.voidedBy} is null or ${table.voidedAt} is not null`
    ),
  ]
)
