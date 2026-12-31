import { getTableConfig, type PgTable } from "drizzle-orm/pg-core"
import { describe, expect, it } from "vitest"
import { group } from "./groups.js"
import { sessionElo, sessionStanding } from "./session-results.js"

const namesOf = (columns: readonly { name: string }[]) =>
  columns.map(({ name }) => name)

const uniquesOf = (table: PgTable) =>
  getTableConfig(table).uniqueConstraints.map(({ columns }) => namesOf(columns))

const keysOf = (table: PgTable) =>
  getTableConfig(table)
    .foreignKeys.filter((key) => key.reference().foreignTable !== group)
    .map((key) => {
      const { columns, foreignColumns, foreignTable } = key.reference()
      return [
        getTableConfig(foreignTable).name,
        namesOf(columns),
        namesOf(foreignColumns),
        key.onDelete,
      ]
    })

const SESSION_KEY = [
  "game_session",
  ["groupId", "sessionId"],
  ["groupId", "id"],
  "no action",
]

describe("session_standing", () => {
  it("has each team once in the session, and lets co-champions share the position (RN-102)", () => {
    expect(uniquesOf(sessionStanding)).toEqual([["sessionId", "teamId"]])
  })

  it("is tied to a session and a team of the same group (RN-002)", () => {
    expect(keysOf(sessionStanding)).toEqual([
      SESSION_KEY,
      [
        "team",
        ["groupId", "sessionId", "teamId"],
        ["groupId", "sessionId", "id"],
        "no action",
      ],
    ])
  })
})

describe("session_elo", () => {
  it("has each player once in the session (RN-100)", () => {
    expect(uniquesOf(sessionElo)).toEqual([["sessionId", "playerId"]])
  })

  it("is tied to a session and a player of the same group, who is not deleted (RN-002)", () => {
    expect(keysOf(sessionElo)).toEqual([
      SESSION_KEY,
      ["player", ["groupId", "playerId"], ["groupId", "id"], "no action"],
    ])
  })

  it("keeps the change as it was calculated, without rounding (CALC-07)", () => {
    expect(sessionElo.delta.getSQLType()).toBe("double precision")
  })
})
