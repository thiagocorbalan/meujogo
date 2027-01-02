import { PgDialect, getTableConfig } from "drizzle-orm/pg-core"
import { describe, expect, it } from "vitest"
import { DATABASE_CASING } from "../database.js"
import { group } from "./groups.js"
import { seasonSnapshot } from "./season-snapshots.js"

const namesOf = (columns: readonly { name: string }[]) =>
  columns.map(({ name }) => name)

const { columns, checks, foreignKeys, uniqueConstraints } =
  getTableConfig(seasonSnapshot)

describe("season_snapshot (RN-131)", () => {
  it("has each player once in the season", () => {
    expect(uniqueConstraints.map((key) => namesOf(key.columns))).toEqual([
      ["seasonId", "playerId"],
    ])
  })

  it("is tied to a season and a player of the same group, who are not deleted (RN-002)", () => {
    expect(
      foreignKeys
        .filter((key) => key.reference().foreignTable !== group)
        .map((key) => {
          const { columns, foreignColumns, foreignTable } = key.reference()
          return [
            getTableConfig(foreignTable).name,
            namesOf(columns),
            namesOf(foreignColumns),
            key.onDelete,
          ]
        })
    ).toEqual([
      ["season", ["groupId", "seasonId"], ["groupId", "id"], "no action"],
      ["player", ["groupId", "playerId"], ["groupId", "id"], "no action"],
    ])
  })

  it("keeps only the position empty, of who was not in the list", () => {
    expect(namesOf(columns.filter(({ notNull }) => !notNull))).toEqual([
      "position",
    ])
  })

  it("never counts below zero, and has the champions in the first place", () => {
    const dialect = new PgDialect({ casing: DATABASE_CASING })

    expect(checks.map(({ value }) => dialect.sqlToQuery(value).sql)).toEqual([
      `"season_snapshot"."position" >= 1`,
      `not "season_snapshot"."is_champion" or "season_snapshot"."position" is not distinct from 1`,
      `least("season_snapshot"."points", "season_snapshot"."games_played", "season_snapshot"."wins", "season_snapshot"."draws", "season_snapshot"."losses", "season_snapshot"."goals", "season_snapshot"."assists") >= 0`,
    ])
  })

  it("has no name nor photo of the player", () => {
    expect(namesOf(columns)).toEqual([
      "id",
      "groupId",
      "seasonId",
      "playerId",
      "position",
      "isChampion",
      "points",
      "gamesPlayed",
      "wins",
      "draws",
      "losses",
      "goals",
      "assists",
      "elo",
      "createdAt",
      "updatedAt",
    ])
  })
})
