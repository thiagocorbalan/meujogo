import { describe, expect, it } from "vitest"
import {
  SESSION_IN_PROGRESS_KEY,
  SESSION_START_KEY,
} from "../../../db/schema/index.js"
import { databaseAnswering } from "../../../testing/fake-database.js"
import { SessionAlreadyExistsError } from "../domain/session-errors.js"
import type { Session, SessionConfig } from "../domain/session.js"
import { DrizzleSessionReader } from "./drizzle-session-reader.js"
import { DrizzleSessionScheduler } from "./drizzle-session-scheduler.js"
import { DrizzleSessionWriter } from "./drizzle-session-writer.js"

const CONFIG: SessionConfig = {
  fieldPlayersPerTeam: 4,
  maxTeams: 3,
  sessionDurationMin: 60,
  matchDurationMin: 10,
  changeoverEnabled: false,
  changeoverMin: 2,
  goalkeeperMode: "fixed",
  rotationMode: "two_in_a_row",
  leftoverPolicy: "rotate_loser",
  assistsEnabled: true,
  drawMode: "balanced",
  eloKFactor: 32,
}

const START = new Date("2026-12-29T23:00:00Z")
const START_ROW = "2026-12-29 23:00:00+00"

const SESSION_ROW = [
  "session_1",
  START_ROW,
  "preparing",
  "short",
  6,
  "venue_1",
  null,
  "Rua A",
  null,
  ...Object.values(CONFIG),
]

const session: Session = {
  id: "session_1",
  startsAt: START,
  status: "preparing",
  matchFormat: "short",
  plannedMatches: 6,
  venue: { id: "venue_1", name: null, address: "Rua A", mapsUrl: null },
  config: CONFIG,
}

const ref = { groupId: "group_1", sessionId: "session_1" }
const IN_GROUP = `where ("game_session"."group_id" = $1 and "game_session"."id" = $2)`

describe("DrizzleSessionReader (RN-002)", () => {
  function reading(rows: unknown[][]) {
    const { db, queries } = databaseAnswering(() => rows)
    return { reader: new DrizzleSessionReader(db), queries }
  }

  it("finds only inside the group", async () => {
    const { reader, queries } = reading([SESSION_ROW])

    await expect(reader.find(ref)).resolves.toEqual(session)
    expect(queries[0]?.text).toMatch(new RegExp(`${escaped(IN_GROUP)}$`))
    expect(queries[0]?.params).toEqual(["group_1", "session_1"])
  })

  it("answers null when the group has no such session", async () => {
    await expect(reading([]).reader.find(ref)).resolves.toBeNull()
  })

  it("lists the candidates of the group: in progress, and the closest before and after now", async () => {
    const { reader, queries } = reading([SESSION_ROW])
    const now = new Date("2026-12-29T15:00:00Z")

    await expect(reader.listCandidates("group_1", now)).resolves.toEqual([
      session,
    ])
    const [query, ...others] = queries
    const parts = query?.text.split(" union all ") ?? []
    const notStarted = ["group_1", "preparing", "drawn", now.toISOString(), 1]

    expect(others).toEqual([])
    expect(parts).toHaveLength(3)
    expect(parts[0]).toContain(
      `where ("game_session"."group_id" = $1 and "game_session"."status" = $2) limit $3`
    )
    expect(parts[1]).toContain(
      `"game_session"."status" in ($5, $6)) and "game_session"."starts_at" <= $7) ` +
        `order by "game_session"."starts_at" desc limit $8`
    )
    expect(parts[2]).toContain(
      `"game_session"."status" in ($10, $11)) and "game_session"."starts_at" > $12) ` +
        `order by "game_session"."starts_at" asc limit $13`
    )
    expect(query?.params).toEqual([
      "group_1",
      "in_progress",
      1,
      ...notStarted,
      ...notStarted,
    ])
  })

  it("lists the open games of the group, without locking them", async () => {
    const { reader, queries } = reading([["session_1", "drawn", "venue_1"]])

    await expect(reader.listOpen("group_1")).resolves.toEqual([
      { id: "session_1", status: "drawn", venueId: "venue_1" },
    ])
    expect(queries[0]?.text).toMatch(
      /where \("game_session"\."group_id" = \$1 and "game_session"\."status" in \(\$2, \$3, \$4\)\) order by "game_session"\."id" asc$/
    )
    expect(queries[0]?.params).toEqual([
      "group_1",
      "preparing",
      "drawn",
      "in_progress",
    ])
  })

  it("finds the latest start, apart from the canceled and voided", async () => {
    const { reader, queries } = reading([[START_ROW]])

    await expect(reader.findLatestStart("group_1")).resolves.toEqual(START)
    expect(queries[0]?.text).toContain(
      `"game_session"."status" in ($2, $3, $4, $5)) ` +
        `order by "game_session"."starts_at" desc limit $6`
    )
    expect(queries[0]?.params).toEqual([
      "group_1",
      "preparing",
      "drawn",
      "in_progress",
      "closed",
      1,
    ])
  })

  it("has no latest start before the first session", async () => {
    await expect(
      reading([]).reader.findLatestStart("group_1")
    ).resolves.toBeNull()
  })

  it("reads the configuration of the group without locking it", async () => {
    const { reader, queries } = reading([Object.values(CONFIG)])

    await expect(reader.readConfig("group_1")).resolves.toEqual(CONFIG)
    expect(queries[0]?.text).toMatch(
      /from "group_settings" where "group_settings"."group_id" = \$1$/
    )
  })

  it("fails on a group without settings", async () => {
    await expect(reading([]).reader.readConfig("group_1")).rejects.toThrow(
      "settings"
    )
  })
})

describe("DrizzleSessionScheduler", () => {
  function scheduling(answer: (text: string) => unknown[][]) {
    const { db, queries } = databaseAnswering(answer)
    return { scheduler: new DrizzleSessionScheduler(db), queries }
  }

  it("locks the settings of the group", async () => {
    const { scheduler, queries } = scheduling(() => [Object.values(CONFIG)])

    await expect(scheduler.lockConfig("group_1")).resolves.toEqual(CONFIG)
    expect(queries[0]?.text).toMatch(
      /from "group_settings" where "group_settings"."group_id" = \$1 for update$/
    )
    expect(queries[0]?.params).toEqual(["group_1"])
  })

  it.each([
    [[["session_1"]], true],
    [[], false],
  ])("tells whether a session is in progress", async (rows, expected) => {
    const { scheduler, queries } = scheduling(() => rows)

    await expect(scheduler.hasInProgress("group_1")).resolves.toBe(expected)
    expect(queries[0]?.params.slice(0, 2)).toEqual(["group_1", "in_progress"])
  })

  it("lists what starts in the period, only in the group", async () => {
    const { scheduler, queries } = scheduling(() => [[START_ROW, "canceled"]])
    const to = new Date("2026-12-31T00:00:00Z")

    await expect(
      scheduler.listBetween("group_1", { from: START, to })
    ).resolves.toEqual([{ startsAt: START, status: "canceled" }])
    expect(queries[0]?.text).toContain(
      `where ("game_session"."group_id" = $1 and "game_session"."starts_at" between $2 and $3)`
    )
    expect(queries[0]?.params).toEqual([
      "group_1",
      START.toISOString(),
      to.toISOString(),
    ])
  })

  it.each([
    [null, false],
    ["2026-01-01 00:00:00+00", true],
  ])("finds a venue of the group, archived at %s", async (at, isArchived) => {
    const { scheduler, queries } = scheduling(() => [
      ["venue_1", "Arena", null, null, at],
    ])

    await expect(scheduler.findVenue("group_1", "venue_1")).resolves.toEqual({
      id: "venue_1",
      name: "Arena",
      address: null,
      mapsUrl: null,
      isArchived,
    })
    expect(queries[0]?.text).toContain(
      `where ("venue"."group_id" = $1 and "venue"."id" = $2)`
    )
    expect(queries[0]?.params).toEqual(["group_1", "venue_1"])
  })

  it("answers null when the group has no such venue", async () => {
    await expect(
      scheduling(() => []).scheduler.findVenue("group_1", "venue_1")
    ).resolves.toBeNull()
  })

  const newSession = {
    startsAt: START,
    status: "preparing",
    matchFormat: "short",
    plannedMatches: 6,
    venueId: "venue_1",
    config: CONFIG,
  } as const

  it("creates in the group and in its open season, with the configuration", async () => {
    const { scheduler, queries } = scheduling((text) =>
      text.startsWith("insert") ? [["session_1"]] : [["season_1"]]
    )

    await expect(scheduler.create("group_1", newSession)).resolves.toBe(
      "session_1"
    )
    const [season, insert] = queries
    expect(season?.text).toContain(
      `where ("season"."group_id" = $1 and "season"."status" = $2)`
    )
    expect(season?.params).toEqual(["group_1", "open"])
    expect(insert?.text).toMatch(/^insert into "game_session" /)
    expect(insert?.params).toEqual([
      "group_1",
      "season_1",
      "venue_1",
      START.toISOString(),
      ...["preparing", "short", 6],
      ...Object.values(CONFIG),
    ])
  })

  it.each([
    ["23505", SESSION_START_KEY, true],
    ["23505", SESSION_IN_PROGRESS_KEY, false],
    ["23503", SESSION_START_KEY, false],
  ])(
    "takes the failure %s of %s for another one at the same time: %s (RN-030)",
    async (code, constraint, isSameTime) => {
      const { scheduler } = scheduling((text) => {
        if (!text.startsWith("insert")) return [["season_1"]]
        throw Object.assign(new Error("refused"), { code, constraint })
      })

      const error: unknown = await scheduler
        .create("group_1", newSession)
        .catch((caught: unknown) => caught)

      expect(error).toBeInstanceOf(Error)
      expect(error instanceof SessionAlreadyExistsError).toBe(isSameTime)
    }
  )

  it("fails on a group without an open season", async () => {
    await expect(
      scheduling(() => []).scheduler.create("group_1", newSession)
    ).rejects.toThrow("season")
  })
})

describe("DrizzleSessionWriter", () => {
  function writing(rows: unknown[][]) {
    const { db, queries } = databaseAnswering(() => rows)
    return { writer: new DrizzleSessionWriter(db), queries }
  }

  it("locks the session of the group, and not its venue", async () => {
    const { writer, queries } = writing([SESSION_ROW])

    await expect(writer.lock(ref)).resolves.toEqual(session)
    expect(queries[0]?.text).toMatch(
      new RegExp(`${escaped(IN_GROUP)} for no key update of "game_session"$`)
    )
    expect(queries[0]?.params).toEqual(["group_1", "session_1"])
  })

  it("answers null when the group has no such session", async () => {
    await expect(writing([]).writer.lock(ref)).resolves.toBeNull()
  })

  it("locks the ones that have not started, always in the same order", async () => {
    const { writer, queries } = writing([SESSION_ROW])

    await expect(writer.lockNotStarted("group_1")).resolves.toEqual([session])
    expect(queries[0]?.text).toMatch(
      new RegExp(
        escaped(
          `where ("game_session"."group_id" = $1 and "game_session"."status" in ($2, $3)) ` +
            `order by "game_session"."id" asc for no key update of "game_session"`
        ) + "$"
      )
    )
    expect(queries[0]?.params).toEqual(["group_1", "preparing", "drawn"])
  })

  it("locks the ones that are not over, in the same order", async () => {
    const { writer, queries } = writing([SESSION_ROW])

    await expect(writer.lockOpen("group_1")).resolves.toEqual([session])
    expect(queries[0]?.text).toMatch(
      new RegExp(
        escaped(
          `where ("game_session"."group_id" = $1 and "game_session"."status" in ($2, $3, $4)) ` +
            `order by "game_session"."id" asc for no key update of "game_session"`
        ) + "$"
      )
    )
    expect(queries[0]?.params).toEqual([
      "group_1",
      "preparing",
      "drawn",
      "in_progress",
    ])
  })

  it("locks one more with them, in the same statement and only of the group", async () => {
    const { writer, queries } = writing([SESSION_ROW])

    await expect(writer.lockWithNotStarted(ref)).resolves.toEqual([session])
    expect(queries).toHaveLength(1)
    expect(queries[0]?.text).toMatch(
      new RegExp(
        escaped(
          `where ("game_session"."group_id" = $1 and ` +
            `("game_session"."id" = $2 or "game_session"."status" in ($3, $4))) ` +
            `order by "game_session"."id" asc for no key update of "game_session"`
        ) + "$"
      )
    )
    expect(queries[0]?.params).toEqual([
      "group_1",
      "session_1",
      "preparing",
      "drawn",
    ])
  })

  it("cancels only inside the group, keeping the date", async () => {
    const { writer, queries } = writing([])

    await writer.cancel(ref, START)

    expect(queries[0]?.text).toBe(
      `update "game_session" set "status" = $1, "canceled_at" = $2, "updated_at" = $3 ` +
        `where ("game_session"."group_id" = $4 and "game_session"."id" = $5)`
    )
    expect(queries[0]?.params).toEqual([
      "canceled",
      START.toISOString(),
      expect.any(String),
      "group_1",
      "session_1",
    ])
  })
})

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}
