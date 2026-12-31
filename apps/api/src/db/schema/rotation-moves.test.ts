import { getTableConfig, PgDialect } from "drizzle-orm/pg-core"
import { describe, expect, it } from "vitest"
import { DATABASE_CASING } from "../database.js"
import { group } from "./groups.js"
import { rotationMove } from "./rotation-moves.js"

const table = getTableConfig(rotationMove)
const dialect = new PgDialect({ casing: DATABASE_CASING })
const namesOf = (columns: readonly { name: string }[]) =>
  columns.map(({ name }) => name)

describe("rotation_move", () => {
  it("lets each player enter and leave once in the rotation of a match (RN-096)", () => {
    expect(
      table.uniqueConstraints.map(({ columns }) => namesOf(columns))
    ).toEqual([
      ["matchId", "playerInId"],
      ["matchId", "playerOutId"],
    ])
    expect(
      table.checks.map(({ value }) => dialect.sqlToQuery(value).sql)
    ).toEqual([
      `"rotation_move"."player_in_id" <> "rotation_move"."player_out_id"`,
    ])
    expect(table.columns.filter(({ notNull }) => !notNull)).toEqual([])
  })

  it("is tied to a match, a team and players of the same group, which are not deleted (RN-002)", () => {
    const keys = table.foreignKeys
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
    const inSession = ["groupId", "sessionId", "id"]
    expect(keys).toEqual([
      ["match", ["groupId", "sessionId", "matchId"], inSession, "no action"],
      ["team", ["groupId", "sessionId", "teamId"], inSession, "no action"],
      ["player", ["groupId", "playerInId"], ["groupId", "id"], "no action"],
      ["player", ["groupId", "playerOutId"], ["groupId", "id"], "no action"],
    ])
  })
})
