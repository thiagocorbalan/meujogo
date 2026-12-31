import { describe, expect, it } from "vitest"
import { databaseAnswering } from "../../../testing/fake-database.js"
import { DrizzleAccountAttendance } from "./drizzle-account-attendance.js"
import { DrizzleAttendance } from "./drizzle-attendance.js"
import { DrizzlePlayerRegistry } from "./drizzle-player-registry.js"

const AT = new Date("2026-12-29T15:00:00Z")
const session = { groupId: "group_1", sessionId: "session_1" }
const player = { groupId: "group_1", playerId: "player_1" }
const inSession = { ...session, ...player }

describe("DrizzleAttendance (RN-002)", () => {
  function using(answer: (text: string) => unknown[][] = () => []) {
    const { db, queries } = databaseAnswering(answer)
    return { attendance: new DrizzleAttendance(db), queries }
  }

  it("reads the players of the group with what they have in the session", async () => {
    const { attendance, queries } = using((text) =>
      text.includes(`from "player"`)
        ? [
            [
              "player_1",
              "ana",
              "Ana",
              null,
              "ana.webp",
              "outfield",
              "regular",
              1200,
              "active",
              "queued",
              3,
              null,
            ],
          ]
        : [["team_1", "Time Azul", "Azul", "#0000FF", 1]]
    )

    await expect(attendance.read(session)).resolves.toEqual({
      players: [
        {
          id: "player_1",
          userId: "ana",
          name: "Ana",
          nickname: null,
          avatarKey: "ana.webp",
          position: "outfield",
          type: "regular",
          elo: 1200,
          registration: "active",
          answer: "queued",
          queuePosition: 3,
          teamId: null,
        },
      ],
      teams: [
        {
          id: "team_1",
          name: "Time Azul",
          colorName: "Azul",
          colorHex: "#0000FF",
          position: 1,
        },
      ],
    })
    const [players, teams] = queries
    expect(players?.text).toContain(
      `"attendance"."group_id" = "player"."group_id"`
    )
    expect(players?.text).toContain(`"attendance"."session_id" = $1`)
    expect(players?.text).toContain(
      `"team_player"."group_id" = "player"."group_id"`
    )
    expect(players?.text).toContain(
      `"team_player"."session_id" = $2 and "team_player"."left_at" is null`
    )
    expect(players?.text).toContain(`where "player"."group_id" = $3 order by`)
    expect(players?.params).toEqual(["session_1", "session_1", "group_1"])
    expect(teams?.text).toContain(
      `where ("team"."group_id" = $1 and "team"."session_id" = $2) order by "team"."position"`
    )
    expect(teams?.params).toEqual(["group_1", "session_1"])
  })

  it.each(["skill", "pace", "field_position", "email"])(
    "does not even read %s (RN-216)",
    async (column) => {
      const { attendance, queries } = using()

      await attendance.read(session)

      expect(queries.map(({ text }) => text).join()).not.toContain(
        `"${column}"`
      )
    }
  )

  it("keeps one answer for each player, changing it only inside the group", async () => {
    const { attendance, queries } = using()

    await attendance.saveAnswer(inSession, {
      status: "queued",
      queuePosition: 4,
      changedBy: "mila",
    })

    expect(queries[0]?.text).toMatch(/^insert into "attendance" /)
    expect(queries[0]?.text).toMatch(
      /on conflict \("session_id","player_id"\) do update set .* where "attendance"."group_id" = \$\d+$/
    )
    expect(queries[0]?.params).toEqual(
      expect.arrayContaining([
        "group_1",
        "session_1",
        "player_1",
        "queued",
        4,
        "mila",
      ])
    )
    expect(queries[0]?.params.at(-1)).toBe("group_1")
  })

  it("takes who loses the answer out of the goals of the session, also as a replacement", async () => {
    const { attendance, queries } = using()

    await attendance.eraseAnswer(inSession)

    expect(queries[0]).toEqual({
      text: `delete from "session_goalkeeper" where (("session_goalkeeper"."group_id" = $1 and "session_goalkeeper"."session_id" = $2) and ("session_goalkeeper"."player_id" = $3 or "session_goalkeeper"."replacement_player_id" = $4))`,
      params: ["group_1", "session_1", "player_1", "player_1"],
    })
  })

  it("erases, joins and leaves only as the player of that session", async () => {
    const { attendance, queries } = using()
    const mine = (table: string, first: number) =>
      `"${table}"."group_id" = $${first} and "${table}"."session_id" = $${first + 1} and "${table}"."player_id" = $${first + 2}`

    await attendance.eraseAnswer(inSession)
    await attendance.leaveTeam(inSession, AT)
    await attendance.joinTeam(inSession, "team_1", AT)

    const [, erase, leave, join] = queries
    expect(erase?.text).toBe(
      `delete from "attendance" where (${mine("attendance", 1)})`
    )
    expect(leave?.text).toContain(mine("team_player", leave.params.length - 2))
    expect(leave?.text).toContain(`"team_player"."left_at" is null`)
    expect(leave?.params).toContain(AT.toISOString())
    expect(join?.params).toEqual(
      expect.arrayContaining(["group_1", "session_1", "player_1", "team_1"])
    )
  })
})

describe("DrizzlePlayerRegistry (RN-002)", () => {
  function using(rows: unknown[][] = []) {
    const { db, queries } = databaseAnswering(() => rows)
    return { registry: new DrizzlePlayerRegistry(db), queries }
  }

  it.each([
    [[["player_1"]], "player_1"],
    [[], null],
  ] as const)("locks the player inside the group", async (rows, expected) => {
    const { registry, queries } = using(rows.map((row) => [...row]))

    await expect(registry.lock(player)).resolves.toBe(expected)
    await expect(
      registry.lockByAccount({ groupId: "group_1", userId: "ana" })
    ).resolves.toBe(expected)
    expect(queries.map(({ text }) => text.split(" where ")[1])).toEqual([
      `("player"."group_id" = $1 and "player"."id" = $2) for no key update`,
      `("player"."group_id" = $1 and "player"."user_id" = $2) for no key update`,
    ])
    expect(queries.map(({ params }) => params)).toEqual([
      ["group_1", "player_1"],
      ["group_1", "ana"],
    ])
  })

  it("changes the status only inside the group", async () => {
    const { registry, queries } = using()

    await registry.saveStatus(player, "injured")

    expect(queries[0]?.text).toMatch(
      /^update "player" set "status" = \$1.* where \("player"."group_id" = \$\d and "player"."id" = \$\d\)$/
    )
    expect(queries[0]?.params[0]).toBe("injured")
    expect(queries[0]?.params.slice(-2)).toEqual(["group_1", "player_1"])
  })

  it("keeps the injury that is already open, and closes only the open one", async () => {
    const { registry, queries } = using()

    await registry.openInjury({
      ...player,
      sessionId: "session_1",
      injuredAt: AT,
    })
    await registry.releaseInjury(player, AT)

    expect(queries[0]?.text).toMatch(
      /on conflict \("player_id"\) where .*"released_at" is null do nothing$/
    )
    expect(queries[1]?.text).toContain(`"player_injury"."released_at" is null)`)
    expect(queries[1]?.params.slice(-2)).toEqual(["group_1", "player_1"])
  })
})

describe("DrizzlePlayerRegistry: an injury that did not happen", () => {
  const injury = {
    ...{ groupId: "group_1", playerId: "player_1", sessionId: "session_1" },
    injuredAt: AT,
  }

  it.each([
    ["still open", [[null]], true],
    ["already over", [["2026-12-30 12:00:00+00"]], false],
    ["not there", [], false],
  ])("is erased, and tells whether it was %s", async (_what, rows, isOpen) => {
    const { db, queries } = databaseAnswering(() => rows)
    await expect(
      new DrizzlePlayerRegistry(db).eraseInjury(injury)
    ).resolves.toBe(isOpen)
    expect(queries[0]?.text).toMatch(/^delete from "player_injury" where/)
    expect(queries[0]?.params).toEqual([
      ...["group_1", "player_1", "session_1", AT.toISOString()],
    ])
  })
})

describe("DrizzleAccountAttendance (RN-239)", () => {
  it("locks in the same order as everyone, and erases only what is of the account", async () => {
    const { db, queries } = databaseAnswering((text) =>
      text.startsWith("select")
        ? [
            ["session_1", "preparing"],
            ["session_2", "drawn"],
          ]
        : []
    )
    const attendance = new DrizzleAccountAttendance(db)

    const locked = await attendance.lockOpenSessions("ana")
    const sessionIds = locked.map(({ id }) => id)
    await attendance.erase("ana", sessionIds, AT)

    expect(sessionIds).toEqual(["session_1", "session_2"])
    const [lock, leave, goals, erase] = queries
    const ofTheAccount = `in (select "id" from "player" where "player"."user_id" = $`
    expect(lock?.text).toMatch(
      /order by "game_session"."id" asc for no key update$/
    )
    expect(lock?.params).toEqual(["ana", "preparing", "drawn", "in_progress"])
    expect(leave?.text).toMatch(/^update "team_player" set "left_at" = /)
    expect(leave?.text).toContain(ofTheAccount)
    expect(goals?.text).toMatch(/^delete from "session_goalkeeper" where /)
    expect(goals?.text).toContain(`"player_id" ${ofTheAccount}`)
    expect(goals?.text).toContain(`"replacement_player_id" ${ofTheAccount}`)
    expect(goals?.params).toEqual(["session_1", "session_2", "ana", "ana"])
    expect(erase?.text).toMatch(/^delete from "attendance" where /)
    expect(erase?.text).toContain(ofTheAccount)
    expect(erase?.params).toEqual(["session_1", "session_2", "ana"])
  })

  it("looks for a place only of the account, in the sessions that it got", async () => {
    const { db, queries } = databaseAnswering(() => [["attendance_1"]])
    const attendance = new DrizzleAccountAttendance(db)

    await expect(
      attendance.hasPlace("ana", ["session_1", "session_2"])
    ).resolves.toBe(true)

    const [query] = queries
    expect(query?.text).toContain(
      `on ("player"."group_id" = "attendance"."group_id" and "player"."id" = "attendance"."player_id")`
    )
    expect(query?.text).toContain(
      `where ("player"."user_id" = $1 and "attendance"."session_id" in ($2, $3) and "attendance"."status" in ($4, $5))`
    )
    expect(query?.params).toEqual([
      ...["ana", "session_1", "session_2", "confirmed", "queued"],
      1,
    ])
  })

  it("has no place without a row, nor asks when there is no session", async () => {
    const { db, queries } = databaseAnswering(() => [])
    const attendance = new DrizzleAccountAttendance(db)

    await expect(attendance.hasPlace("ana", ["session_1"])).resolves.toBe(false)
    await expect(attendance.hasPlace("ana", [])).resolves.toBe(false)
    expect(queries).toHaveLength(1)
  })
})
