import { MAX_GROUP_RULES, sessionConfigSchema } from "@meujogo/shared"
import { SQL, is } from "drizzle-orm"
import {
  PgDialect,
  PgTable,
  getTableConfig,
  type IndexColumn,
} from "drizzle-orm/pg-core"
import { describe, expect, it } from "vitest"
import { DATABASE_CASING } from "../database.js"
import * as schema from "./index.js"

const TABLES_OUTSIDE_A_GROUP = [
  "user",
  "session",
  "account",
  "verification",
  "rate_limit",
  "two_factor",
  "group",
  "admin_audit_log",
  "account_limit",
  "pro_waitlist",
  "feature_flag",
]

const tables = Object.values(schema as Record<string, unknown>)
  .filter((value): value is PgTable => is(value, PgTable))
  .map(getTableConfig)

const domainTables = tables.filter(
  ({ name }) => !TABLES_OUTSIDE_A_GROUP.includes(name)
)

const dialect = new PgDialect({ casing: DATABASE_CASING })

function tableNamed(name: string) {
  const table = tables.find((candidate) => candidate.name === name)
  if (!table) throw new Error(`No table ${name}`)
  return table
}

function uniqueIndexes(name: string) {
  return tableNamed(name)
    .indexes.filter(({ config }) => config.unique)
    .map(({ config }) => ({
      columns: config.columns.map((column) => (column as IndexColumn).name),
      where: config.where && dialect.sqlToQuery(config.where).sql,
    }))
}

describe("group scope (RN-002, RN-004)", () => {
  it("covers the tables of the group", () => {
    expect(domainTables.map(({ name }) => name)).toEqual(
      expect.arrayContaining([
        "attendance",
        "feature_flag_override",
        "game_session",
        "group_audit_log",
        "group_member",
        "match",
        "match_event",
        "match_pause",
        "match_player",
        "group_rules",
        "group_settings",
        "group_slug_history",
        "invite",
        "player",
        "player_injury",
        "rotation_move",
        "rules_ack",
        "season",
        "session_goalkeeper",
        "team",
        "team_player",
        "venue",
      ])
    )
  })

  it.each(domainTables.map((table) => [table.name, table] as const))(
    "%s has a required group_id that references group",
    (_name, table) => {
      const column = table.columns.find(({ name }) => name === "groupId")
      const target = table.foreignKeys
        .map((key) => key.reference())
        .find(({ columns }) => columns.length === 1 && columns[0] === column)

      expect(column?.notNull).toBe(true)
      expect(target?.foreignTable).toBe(schema.group)
      expect(target?.foreignColumns).toEqual([schema.group.id])
    }
  )
})

describe("account constraints", () => {
  it("allow a single authenticator per account", () => {
    expect(schema.twoFactor.userId.isUnique).toBe(true)
  })

  it.each(["account_limit", "pro_waitlist"])(
    "keep one line of %s per account, which goes away with it (RN-234)",
    (name) => {
      const { columns, foreignKeys } = tableNamed(name)
      const [account, ...others] = foreignKeys

      expect(
        columns.filter(({ primary }) => primary).map((column) => column.name)
      ).toEqual(["userId"])
      expect(others).toEqual([])
      expect(account?.reference().foreignTable).toBe(schema.user)
      expect(account?.onDelete).toBe("cascade")
    }
  )

  it("never allow a negative limit of groups (RN-175)", () => {
    expect(schema.accountLimit.maxGroupsOwned.notNull).toBe(true)
    expect(
      tableNamed("account_limit").checks.map(
        ({ value }) => dialect.sqlToQuery(value).sql
      )
    ).toEqual([`"account_limit"."max_groups_owned" >= 0`])
  })
})

describe("feature flag constraints (RN-200, RN-202)", () => {
  it("let a new flag be born off", () => {
    const { enabledByDefault } = schema.featureFlag

    expect(schema.featureFlag.key.primary).toBe(true)
    expect(enabledByDefault.notNull).toBe(true)
    expect(enabledByDefault.default).toBe(false)
  })

  it("allow a single exception per flag and group, without a default", () => {
    expect(
      tableNamed("feature_flag_override").primaryKeys.map(({ columns }) =>
        columns.map(({ name }) => name)
      )
    ).toEqual([["flagKey", "groupId"]])
    expect(schema.featureFlagOverride.enabled.notNull).toBe(true)
  })

  it("remove the exceptions with the flag, and keep them without their author", () => {
    const onDeleteOf = (target: PgTable) =>
      tableNamed("feature_flag_override").foreignKeys.find(
        (key) => key.reference().foreignTable === target
      )?.onDelete

    expect(onDeleteOf(schema.featureFlag)).toBe("cascade")
    expect(onDeleteOf(schema.user)).toBe("set null")
    expect(schema.featureFlagOverride.updatedBy.notNull).toBe(false)
  })
})

describe("deleted account (RN-235, RN-236, RN-238)", () => {
  it("leaves a player without account, nickname and photo, and inactive", () => {
    expect(schema.player.removedAt.notNull).toBe(false)
    expect(
      tableNamed("player").checks.map(({ name, value }) => [
        name,
        dialect.sqlToQuery(value).sql,
      ])
    ).toEqual([
      [
        "player_removed_is_empty",
        `"player"."removed_at" is null or (` +
          `num_nonnulls("player"."user_id", "player"."nickname", "player"."avatar_key") = 0 ` +
          `and "player"."status" = 'inactive')`,
      ],
    ])
  })

  it("may close a group", () => {
    expect(schema.group.closedAt.notNull).toBe(false)
  })

  it.each([
    ["player", "userId"],
    ["invite", "createdBy"],
    ["group_rules", "updatedBy"],
    ["game_session", "voidedBy"],
    ["attendance", "updatedBy"],
    ["match_event", "createdBy"],
    ["match_event", "voidedBy"],
    ["admin_audit_log", "actorId"],
    ["group_audit_log", "actorId"],
    ["group_audit_log", `("group_audit_log"."data" ->> 'userId')`],
  ])("is found in %s by an index that starts at %s", (table, column) => {
    const firstColumns = tableNamed(table).indexes.map(
      ({ config: { columns } }) =>
        is(columns[0], SQL)
          ? dialect.sqlToQuery(columns[0]).sql
          : (columns[0] as IndexColumn).name
    )

    expect(firstColumns).toContain(column)
  })
})

describe("group constraints", () => {
  it("allow a single owner and a single membership per account", () => {
    expect(uniqueIndexes("group_member")).toEqual([
      { columns: ["groupId"], where: `"group_member"."role" = 'owner'` },
      {
        columns: ["requestedPlayerId"],
        where: `"group_member"."requested_player_id" is not null`,
      },
    ])
    expect(
      tableNamed("group_member").uniqueConstraints.map(({ columns }) =>
        columns.map(({ name }) => name)
      )
    ).toEqual([
      ["groupId", "userId"],
      ["groupId", "id"],
    ])
  })

  it("allow a single open season (RN-130)", () => {
    expect(uniqueIndexes("season")).toEqual([
      { columns: ["groupId"], where: `"season"."status" = 'open'` },
    ])
  })

  it("allow a single group per slug (RN-015)", () => {
    expect(schema.group.slug.isUnique).toBe(true)
  })

  it("allow a single group per old slug (RN-015)", () => {
    expect(schema.groupSlugHistory.slug.primary).toBe(true)
  })

  it("let a group have no emblem and no color, and check the format of the color", () => {
    expect(schema.group.emblemKey.notNull).toBe(false)
    expect(schema.group.accentColor.notNull).toBe(false)
    expect(
      tableNamed("group").checks.map(
        ({ value }) => dialect.sqlToQuery(value).sql
      )
    ).toEqual([`"group"."accent_color" ~ '^#[0-9A-F]{6}$'`])
  })

  it("keep the settings inside the ranges of RN-010", () => {
    const checks = tableNamed("group_settings").checks.map(
      ({ value }) => dialect.sqlToQuery(value).sql
    )
    expect(checks).toEqual([
      `"group_settings"."field_players_per_team" between 3 and 11`,
      `"group_settings"."max_teams" between 2 and 6`,
      `"group_settings"."session_duration_min" between 20 and 300`,
      `"group_settings"."match_duration_min" between 3 and 60`,
      `"group_settings"."changeover_min" between 0 and 10`,
      `"group_settings"."elo_k_factor" between 8 and 64`,
    ])
  })

  it("have no database default beyond id and dates", () => {
    const withDefault = ["group", ...domainTables.map(({ name }) => name)]
      .flatMap((name) => tableNamed(name).columns)
      .filter(({ hasDefault }) => hasDefault)
      .map(({ name }) => name)
    expect([...new Set(withDefault)].sort()).toEqual([
      "createdAt",
      "id",
      "updatedAt",
    ])
  })
})

describe("player constraints", () => {
  it("allow a single player per account in a group", () => {
    expect(
      tableNamed("player").uniqueConstraints.map(({ columns }) =>
        columns.map(({ name }) => name)
      )
    ).toEqual([
      ["groupId", "userId"],
      ["groupId", "id"],
    ])
  })

  it("index the group and the status", () => {
    expect(
      tableNamed("player").indexes.map(({ config }) =>
        config.columns.map((column) => (column as IndexColumn).name)
      )
    ).toContainEqual(["groupId", "status"])
  })

  it("keep the player when the account goes away", () => {
    const account = tableNamed("player").foreignKeys.find(
      (key) => key.reference().foreignTable === schema.user
    )
    expect(account?.onDelete).toBe("set null")
  })

  it("make optional only what the player may not have", () => {
    const optional = tableNamed("player")
      .columns.filter(({ notNull }) => !notNull)
      .map(({ name }) => name)
    expect(optional.sort()).toEqual([
      "attributesRatedAt",
      "avatarKey",
      "nickname",
      "removedAt",
      "userId",
    ])
  })
})

describe("invite constraints (RN-154)", () => {
  it("allow a single link per group, and a single group per link", () => {
    expect(schema.invite.groupId.primary).toBe(true)
    expect(schema.invite.token.isUnique).toBe(true)
  })

  it("keep the link when the account of its author goes away", () => {
    const account = tableNamed("invite").foreignKeys.find(
      (key) => key.reference().foreignTable === schema.user
    )
    expect(account?.onDelete).toBe("set null")
    expect(schema.invite.createdBy.notNull).toBe(false)
  })
})

describe("join request constraints (RN-231)", () => {
  it("tie the requested player to the group, and keep it while requested", () => {
    const key = tableNamed("group_member").foreignKeys.find(
      (candidate) => candidate.reference().foreignTable === schema.player
    )
    const names = (columns: { name: string }[] = []) =>
      columns.map(({ name }) => name)

    expect(key?.getName()).toBe(schema.REQUESTED_PLAYER_KEY)
    expect(names(key?.reference().columns)).toEqual([
      "groupId",
      "requestedPlayerId",
    ])
    expect(names(key?.reference().foreignColumns)).toEqual(["groupId", "id"])
    expect(key?.onDelete).toBe("no action")
  })

  it("fill the choice only while pending, with a player or a name and a position", () => {
    const [choice, ...others] = tableNamed("group_member").checks.map(
      ({ value }) =>
        dialect
          .sqlToQuery(value)
          .sql.replaceAll('"group_member".', "")
          .replace(/\s+/g, " ")
          .trim()
    )

    expect(others).toEqual([])
    expect(choice).toBe(
      `case when "status" <> 'pending' ` +
        `then num_nonnulls("requested_player_id", "requested_name", "requested_position") = 0 ` +
        `when "requested_player_id" is null ` +
        `then num_nonnulls("requested_name", "requested_position") = 2 ` +
        `else num_nonnulls("requested_name", "requested_position") = 0 end`
    )
  })
})

describe("session constraints", () => {
  const namesOf = (columns: { name: string }[] = []) =>
    columns.map(({ name }) => name)

  it("allow a single session per start, apart from the canceled ones (RN-030)", () => {
    expect(uniqueIndexes("game_session")).toContainEqual({
      columns: ["groupId", "startsAt"],
      where: `"game_session"."status" <> 'canceled'`,
    })
  })

  it("allow a single session in progress per group (RN-021)", () => {
    expect(uniqueIndexes("game_session")).toContainEqual({
      columns: ["groupId"],
      where: `"game_session"."status" = 'in_progress'`,
    })
  })

  it.each([
    ["venue", schema.venue, "venueId"],
    ["season", schema.season, "seasonId"],
  ])(
    "tie the session to a %s of its own group, which it keeps from being deleted (RN-002, RN-013)",
    (name, table, column) => {
      const key = tableNamed("game_session").foreignKeys.find(
        (candidate) => candidate.reference().foreignTable === table
      )

      expect(namesOf(key?.reference().columns)).toEqual(["groupId", column])
      expect(namesOf(key?.reference().foreignColumns)).toEqual([
        "groupId",
        "id",
      ])
      expect(key?.onDelete).toBe("no action")
      expect(
        tableNamed(name).uniqueConstraints.map(({ columns }) =>
          namesOf(columns)
        )
      ).toContainEqual(["groupId", "id"])
    }
  )

  it("let the next tables point to a session of their own group", () => {
    expect(
      tableNamed("game_session").uniqueConstraints.map(({ columns }) =>
        namesOf(columns)
      )
    ).toEqual([["groupId", "id"]])
  })

  it("copy every parameter of the configuration (RN-012)", () => {
    const { columns } = tableNamed("game_session")

    for (const field of Object.keys(sessionConfigSchema.shape)) {
      const column = columns.find(({ name }) => name === field)
      expect([field, column?.notNull]).toEqual([field, true])
    }
  })

  it("plan at least one match (RN-031)", () => {
    expect(
      tableNamed("game_session").checks.map(
        ({ value }) => dialect.sqlToQuery(value).sql
      )
    ).toContain(`"game_session"."planned_matches" >= 1`)
  })

  it("start with two different teams of the session, or with none chosen (RN-091)", () => {
    const [teamA, teamB] = [
      `"game_session"."first_team_a_id"`,
      `"game_session"."first_team_b_id"`,
    ]
    expect(
      tableNamed("game_session").checks.map(
        ({ value }) => dialect.sqlToQuery(value).sql
      )
    ).toContain(
      `(${teamA} is null) = (${teamB} is null) and ${teamA} <> ${teamB}`
    )
    expect(
      tableNamed("game_session")
        .foreignKeys.map((key) => key.reference())
        .filter(({ foreignTable }) => foreignTable === schema.team)
        .map(({ columns, foreignColumns }) => [
          namesOf(columns),
          namesOf(foreignColumns),
        ])
    ).toEqual([
      [
        ["groupId", "id", "firstTeamAId"],
        ["groupId", "sessionId", "id"],
      ],
      [
        ["groupId", "id", "firstTeamBId"],
        ["groupId", "sessionId", "id"],
      ],
    ])
  })

  it("make optional only what has not happened yet", () => {
    const optional = tableNamed("game_session").columns.filter(
      ({ notNull }) => !notNull
    )
    expect(namesOf(optional).sort()).toEqual([
      "canceledAt",
      "closedAt",
      "firstTeamAId",
      "firstTeamBId",
      "voidedAt",
      "voidedBy",
    ])
  })
})

describe("attendance constraints", () => {
  const namesOf = (columns: { name: string }[] = []) =>
    columns.map(({ name }) => name)
  const uniquesOf = (name: string) =>
    tableNamed(name).uniqueConstraints.map(({ columns }) => namesOf(columns))
  const checksOf = (name: string) =>
    tableNamed(name).checks.map(({ value }) => dialect.sqlToQuery(value).sql)
  const optionalOf = (name: string) =>
    namesOf(tableNamed(name).columns.filter(({ notNull }) => !notNull)).sort()

  it.each([
    ["attendance", schema.gameSession, ["groupId", "sessionId"]],
    ["attendance", schema.player, ["groupId", "playerId"]],
    ["player_injury", schema.gameSession, ["groupId", "sessionId"]],
    ["player_injury", schema.player, ["groupId", "playerId"]],
    ["session_goalkeeper", schema.gameSession, ["groupId", "sessionId"]],
    ["session_goalkeeper", schema.player, ["groupId", "playerId"]],
    ["team", schema.gameSession, ["groupId", "sessionId"]],
    ["team_player", schema.player, ["groupId", "playerId"]],
  ])(
    "tie %s to its own group, and keep what it points to from being deleted (RN-002)",
    (name, target, columns) => {
      const key = tableNamed(name).foreignKeys.find(
        (candidate) => candidate.reference().foreignTable === target
      )

      expect(namesOf(key?.reference().columns)).toEqual(columns)
      expect(namesOf(key?.reference().foreignColumns)).toEqual([
        "groupId",
        "id",
      ])
      expect(key?.onDelete).toBe("no action")
    }
  )

  it("allow a single answer per player and a single player per place in the queue", () => {
    expect(uniquesOf("attendance")).toEqual([["sessionId", "playerId"]])
    expect(uniqueIndexes("attendance")).toEqual([
      {
        columns: ["sessionId", "queuePosition"],
        where: `"attendance"."queue_position" is not null`,
      },
    ])
  })

  it("give a place in the queue to who is queued, and only to them", () => {
    expect(checksOf("attendance")).toEqual([
      `("attendance"."status" = 'queued') = ("attendance"."queue_position" is not null)`,
      `"attendance"."queue_position" >= 1`,
    ])
    expect(optionalOf("attendance")).toEqual(["queuePosition", "updatedBy"])
  })

  it("keep the answer when the account of its author goes away", () => {
    const account = tableNamed("attendance").foreignKeys.find(
      (key) => key.reference().foreignTable === schema.user
    )
    expect(account?.onDelete).toBe("set null")
  })

  it("allow a single open injury per player, with or without a session (RN-034)", () => {
    expect(uniqueIndexes("player_injury")).toEqual([
      {
        columns: ["playerId"],
        where: `"player_injury"."released_at" is null`,
      },
    ])
    expect(optionalOf("player_injury")).toEqual(["releasedAt", "sessionId"])
  })

  it("allow a single team per color and per position in a session", () => {
    expect(uniquesOf("team")).toEqual([
      ["groupId", "sessionId", "id"],
      ["sessionId", "colorHex"],
      ["sessionId", "position"],
    ])
    expect(checksOf("team")).toEqual([
      `"team"."color_hex" ~ '^#[0-9A-F]{6}$'`,
      `"team"."matches_before_creation" >= 0`,
    ])
    expect(optionalOf("team")).toEqual(["matchesBeforeCreation"])
  })

  it("tie the player of a team to the session of that team", () => {
    const key = tableNamed("team_player").foreignKeys.find(
      (candidate) => candidate.reference().foreignTable === schema.team
    )

    expect(namesOf(key?.reference().columns)).toEqual([
      "groupId",
      "sessionId",
      "teamId",
    ])
    expect(namesOf(key?.reference().foreignColumns)).toEqual([
      "groupId",
      "sessionId",
      "id",
    ])
  })

  it("allow a single goalkeeper per side or team, and a single goal per player (RN-050)", () => {
    expect(uniquesOf("session_goalkeeper")).toEqual([
      ["sessionId", "side"],
      ["sessionId", "teamId"],
      ["sessionId", "playerId"],
    ])
    expect(checksOf("session_goalkeeper")).toEqual([
      `num_nonnulls("session_goalkeeper"."side", "session_goalkeeper"."team_id") = 1`,
      `"session_goalkeeper"."replacement_player_id" <> "session_goalkeeper"."player_id"`,
    ])
    expect(optionalOf("session_goalkeeper")).toEqual([
      "replacementPlayerId",
      "side",
      "teamId",
    ])
  })

  it("tie the goalkeeper to a team of the session, and the replacement to the group", () => {
    const keys = tableNamed("session_goalkeeper").foreignKeys
    const team = keys.find(
      (key) => key.reference().foreignTable === schema.team
    )
    const replacement = keys.find(
      (key) => key.getName() === "session_goalkeeper_replacement_fk"
    )

    expect(namesOf(team?.reference().columns)).toEqual([
      "groupId",
      "sessionId",
      "teamId",
    ])
    expect(namesOf(team?.reference().foreignColumns)).toEqual([
      "groupId",
      "sessionId",
      "id",
    ])
    expect(replacement?.reference().foreignTable).toBe(schema.player)
    expect(namesOf(replacement?.reference().columns)).toEqual([
      "groupId",
      "replacementPlayerId",
    ])
  })

  it("allow a single open team per player in a session", () => {
    expect(uniqueIndexes("team_player")).toEqual([
      {
        columns: ["sessionId", "playerId"],
        where: `"team_player"."left_at" is null`,
      },
    ])
    expect(optionalOf("team_player")).toEqual(["leftAt"])
  })
})

describe("match constraints", () => {
  const namesOf = (columns: { name: string }[] = []) =>
    columns.map(({ name }) => name)
  const uniquesOf = (name: string) =>
    tableNamed(name).uniqueConstraints.map(({ columns }) => namesOf(columns))
  const checksOf = (name: string) =>
    tableNamed(name).checks.map(({ value }) => dialect.sqlToQuery(value).sql)
  const optionalOf = (name: string) =>
    namesOf(tableNamed(name).columns.filter(({ notNull }) => !notNull)).sort()
  const keysOf = (name: string) =>
    tableNamed(name)
      .foreignKeys.filter(
        (key) => key.reference().foreignTable !== schema.group
      )
      .map((key) => {
        const { columns, foreignColumns, foreignTable } = key.reference()
        return {
          columns: namesOf(columns),
          target: getTableConfig(foreignTable).name,
          targetColumns: namesOf(foreignColumns),
          onDelete: key.onDelete,
        }
      })
  const teamKey = (column: string) => ({
    columns: ["groupId", "sessionId", column],
    target: "team",
    targetColumns: ["groupId", "sessionId", "id"],
    onDelete: "no action",
  })

  it("allow a single open match per session (UC-11 E1)", () => {
    expect(uniqueIndexes("match")).toEqual([
      {
        columns: ["sessionId"],
        where: `"match"."status" <> 'finished'`,
      },
    ])
  })

  it("number each match of a session once, and let the next tables point to it", () => {
    expect(uniquesOf("match")).toEqual([
      ["groupId", "id"],
      ["groupId", "sessionId", "id"],
      ["sessionId", "number"],
    ])
  })

  it("tie the match and its two teams to the same session and group (RN-002)", () => {
    expect(keysOf("match")).toEqual([
      {
        columns: ["endedBy"],
        target: "user",
        targetColumns: ["id"],
        onDelete: "set null",
      },
      {
        columns: ["groupId", "sessionId"],
        target: "game_session",
        targetColumns: ["groupId", "id"],
        onDelete: "no action",
      },
      teamKey("teamAId"),
      teamKey("teamBId"),
    ])
  })

  it("play two different teams, end after the start and let one of the two stay", () => {
    expect(checksOf("match")).toEqual([
      `"match"."number" >= 1`,
      `"match"."team_a_id" <> "match"."team_b_id"`,
      `"match"."advancing_team_id" in ("match"."team_a_id", "match"."team_b_id")`,
      `"match"."queue_team_id" in ("match"."team_a_id", "match"."team_b_id")`,
      `("match"."status" = 'in_progress') = ("match"."ended_at" is null)`,
      `"match"."ended_at" >= "match"."started_at"`,
      `"match"."ended_by" is null or "match"."ended_at" is not null`,
    ])
    expect(optionalOf("match")).toEqual([
      "advancingTeamId",
      "endedAt",
      "endedBy",
      "queueTeamId",
    ])
  })

  it("let each player enter and leave once in the rotation of a match (RN-096)", () => {
    expect(uniquesOf("rotation_move")).toEqual([
      ["matchId", "playerInId"],
      ["matchId", "playerOutId"],
    ])
    expect(checksOf("rotation_move")).toEqual([
      `"rotation_move"."player_in_id" <> "rotation_move"."player_out_id"`,
    ])
    expect(optionalOf("rotation_move")).toEqual([])
  })

  it("tie the rotation to a match, a team and players of the same group (RN-002)", () => {
    const playerKey = (column: string) => ({
      columns: ["groupId", column],
      target: "player",
      targetColumns: ["groupId", "id"],
      onDelete: "no action",
    })
    expect(keysOf("rotation_move")).toEqual([
      {
        columns: ["groupId", "sessionId", "matchId"],
        target: "match",
        targetColumns: ["groupId", "sessionId", "id"],
        onDelete: "no action",
      },
      teamKey("teamId"),
      playerKey("playerInId"),
      playerKey("playerOutId"),
    ])
  })

  it("allow a single open pause per match, each request once (RN-072, RN-181)", () => {
    expect(uniqueIndexes("match_pause")).toEqual([
      {
        columns: ["matchId"],
        where: `"match_pause"."resumed_at" is null`,
      },
    ])
    expect(uniquesOf("match_pause")).toEqual([["matchId", "clientEventId"]])
    expect(checksOf("match_pause")).toEqual([
      `"match_pause"."resumed_at" >= "match_pause"."paused_at"`,
      `("match_pause"."resumed_at" is null) = ("match_pause"."resume_received_at" is null)`,
      `"match_pause"."resume_received_at" >= "match_pause"."resumed_at"`,
    ])
    expect(optionalOf("match_pause")).toEqual(["resumeReceivedAt", "resumedAt"])
    expect(keysOf("match_pause")).toEqual([
      {
        columns: ["groupId", "matchId"],
        target: "match",
        targetColumns: ["groupId", "id"],
        onDelete: "no action",
      },
    ])
  })

  it("allow a single open participation per player in a match (RN-063)", () => {
    expect(uniqueIndexes("match_player")).toEqual([
      {
        columns: ["matchId", "playerId"],
        where: `"match_player"."left_at_s" is null`,
      },
    ])
    expect(uniquesOf("match_player")).toEqual([])
    expect(checksOf("match_player")).toEqual([
      `"match_player"."entered_at_s" >= 0`,
      `"match_player"."left_at_s" >= "match_player"."entered_at_s"`,
    ])
    expect(optionalOf("match_player")).toEqual(["leftAtS"])
  })

  it("tie the participation to a match and a team of the same session", () => {
    expect(keysOf("match_player")).toEqual([
      {
        columns: ["groupId", "sessionId", "matchId"],
        target: "match",
        targetColumns: ["groupId", "sessionId", "id"],
        onDelete: "no action",
      },
      teamKey("teamId"),
      {
        columns: ["groupId", "playerId"],
        target: "player",
        targetColumns: ["groupId", "id"],
        onDelete: "no action",
      },
    ])
  })
})

describe("match event constraints", () => {
  const event = () => tableNamed("match_event")
  const keys = () =>
    event().foreignKeys.map((key) => {
      const { columns, foreignColumns, foreignTable } = key.reference()
      return [
        columns.map(({ name }) => name).join(),
        getTableConfig(foreignTable).name,
        foreignColumns.map(({ name }) => name).join(),
        key.onDelete,
      ]
    })

  it("keep each event once per match", () => {
    expect(
      event().uniqueConstraints.map(({ columns }) =>
        columns.map(({ name }) => name)
      )
    ).toEqual([["matchId", "clientEventId"]])
  })

  it("tie the event to a match, a team and players of the same group", () => {
    expect(keys()).toEqual([
      ["groupId", "group", "id", "no action"],
      ["createdBy", "user", "id", "set null"],
      ["voidedBy", "user", "id", "set null"],
      [
        "groupId,sessionId,matchId",
        "match",
        "groupId,sessionId,id",
        "no action",
      ],
      ["groupId,sessionId,teamId", "team", "groupId,sessionId,id", "no action"],
      ["groupId,playerId", "player", "groupId,id", "no action"],
      ["groupId,relatedPlayerId", "player", "groupId,id", "no action"],
    ])
  })

  it("start at the beginning of the match, with two people, and are voided at some time", () => {
    expect(
      event().checks.map(({ value }) => dialect.sqlToQuery(value).sql)
    ).toEqual([
      `"match_event"."minute_s" >= 0`,
      `"match_event"."related_player_id" <> "match_event"."player_id"`,
      `"match_event"."voided_by" is null or "match_event"."voided_at" is not null`,
    ])
  })

  it("make optional only what an event may not have", () => {
    expect(
      event()
        .columns.filter(({ notNull }) => !notNull)
        .map(({ name }) => name)
        .sort()
    ).toEqual([
      "createdBy",
      "minuteS",
      "playerId",
      "relatedPlayerId",
      "voidedAt",
      "voidedBy",
    ])
  })

  it("are found by match, by session and by player", () => {
    expect(
      event().indexes.map(({ config }) =>
        config.columns.map((column) => (column as IndexColumn).name)
      )
    ).toEqual(
      expect.arrayContaining([
        ["matchId", "minuteS"],
        ["groupId", "sessionId"],
        ["groupId", "playerId"],
      ])
    )
  })
})

describe("venue constraints (RN-013)", () => {
  it("allow a single default venue per group", () => {
    expect(uniqueIndexes("venue")).toEqual([
      { columns: ["groupId"], where: `"venue"."is_default"` },
    ])
  })

  it("never allow an archived default venue", () => {
    expect(
      tableNamed("venue").checks.map(
        ({ value }) => dialect.sqlToQuery(value).sql
      )
    ).toEqual([`not "venue"."is_default" or "venue"."archived_at" is null`])
  })

  it("index the group", () => {
    expect(
      tableNamed("venue")
        .indexes.filter(({ config }) => !config.unique)
        .map(({ config }) =>
          config.columns.map((column) => (column as IndexColumn).name)
        )
    ).toEqual([["groupId"]])
  })

  it("make optional only what the venue may not have", () => {
    const optional = tableNamed("venue")
      .columns.filter(({ notNull }) => !notNull)
      .map(({ name }) => name)
    expect(optional.sort()).toEqual([
      "address",
      "archivedAt",
      "lat",
      "lng",
      "mapsUrl",
      "name",
    ])
  })
})

describe("group rules constraints (RN-016, RN-017)", () => {
  const checksOf = (name: string) =>
    tableNamed(name).checks.map(({ value }) => dialect.sqlToQuery(value).sql)

  it("keep one text per group, inside the limit of the contract", () => {
    expect(schema.groupRules.groupId.primary).toBe(true)
    expect(checksOf("group_rules")).toEqual([
      `"group_rules"."version" >= 1`,
      `char_length("group_rules"."content_md") <= ${MAX_GROUP_RULES}`,
    ])
  })

  it("keep the text when the account of the editor goes away", () => {
    const account = tableNamed("group_rules").foreignKeys.find(
      (key) => key.reference().foreignTable === schema.user
    )
    expect(account?.onDelete).toBe("set null")
    expect(schema.groupRules.updatedBy.notNull).toBe(false)
  })

  it("allow a single acceptance per member and version", () => {
    expect(
      tableNamed("rules_ack").primaryKeys.map(({ columns }) =>
        columns.map(({ name }) => name)
      )
    ).toEqual([["memberId", "version"]])
    expect(checksOf("rules_ack")).toEqual([`"rules_ack"."version" >= 1`])
  })

  it("tie the acceptance to a member of the same group, and remove both together", () => {
    const member = tableNamed("rules_ack").foreignKeys.find(
      (key) => key.reference().foreignTable === schema.groupMember
    )
    const names = (columns: { name: string }[] = []) =>
      columns.map(({ name }) => name)
    expect(names(member?.reference().columns)).toEqual(["groupId", "memberId"])
    expect(names(member?.reference().foreignColumns)).toEqual(["groupId", "id"])
    expect(member?.onDelete).toBe("cascade")
  })

  it("let a member have seen no version", () => {
    expect(schema.groupMember.rulesSeenVersion.notNull).toBe(false)
  })
})

describe("group audit log", () => {
  const log = () => tableNamed("group_audit_log")

  it("keeps the line when the account goes away", () => {
    const account = log().foreignKeys.find(
      (key) => key.reference().foreignTable === schema.user
    )
    expect(account?.onDelete).toBe("set null")
    expect(
      log()
        .columns.filter(({ notNull }) => !notNull)
        .map(({ name }) => name)
    ).toEqual(["actorId"])
  })

  it("keeps the line when the member leaves the group", () => {
    const targets = log().foreignKeys.map((key) => key.reference().foreignTable)
    expect(targets).not.toContain(schema.groupMember)
  })

  it("indexes the group and the date", () => {
    expect(
      log().indexes.map(({ config }) =>
        config.columns.map((column) => (column as IndexColumn).name)
      )
    ).toContainEqual(["groupId", "createdAt"])
  })
})

describe("admin audit log (RN-192)", () => {
  const log = () => tableNamed("admin_audit_log")

  it("keeps the account of the author from being deleted (RN-234)", () => {
    const [author, ...others] = log().foreignKeys
    expect(others).toEqual([])
    expect(author?.reference().columns.map(({ name }) => name)).toEqual([
      "actorId",
    ])
    expect(author?.reference().foreignTable).toBe(schema.user)
    expect(author?.onDelete).toBe("no action")
  })

  it("makes only the reason optional", () => {
    expect(
      log()
        .columns.filter(({ notNull }) => !notNull)
        .map(({ name }) => name)
    ).toEqual(["reason"])
  })

  it("indexes the target and the date", () => {
    expect(
      log().indexes.map(({ config }) =>
        config.columns.map((column) => (column as IndexColumn).name)
      )
    ).toContainEqual(["targetType", "targetId", "createdAt"])
  })
})
