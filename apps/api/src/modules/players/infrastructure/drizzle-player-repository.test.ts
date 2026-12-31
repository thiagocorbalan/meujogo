import { drizzle } from "drizzle-orm/node-postgres"
import type { Pool } from "pg"
import { describe, expect, it } from "vitest"
import { DATABASE_CASING } from "../../../db/database.js"
import * as schema from "../../../db/schema/index.js"
import {
  PlayerHasHistoryError,
  PlayerRemovedError,
  PlayerRequestedError,
} from "../domain/player-errors.js"
import { newPlayer } from "../domain/player.js"
import { DrizzlePlayerRepository } from "./drizzle-player-repository.js"

const now = new Date("2026-12-26T18:00:00Z")
const ref = { groupId: "group_1", playerId: "player_1" }

interface Query {
  text: string
  params: unknown[]
}

function repositoryAnswering(answer: (query: Query) => unknown[][]) {
  const queries: Query[] = []
  const client = {
    query: async (query: string | { text: string }, params: unknown[] = []) => {
      const text = typeof query === "string" ? query : query.text
      queries.push({ text, params })
      return { rows: answer({ text, params }) }
    },
  }
  const db = drizzle({
    client: client as unknown as Pool,
    schema,
    casing: DATABASE_CASING,
  })
  return { players: new DrizzlePlayerRepository(db), queries }
}

const ROW = [
  "player_1",
  "user_1",
  "Gustavo",
  "Guga",
  "outfield",
  "regular",
  "active",
  1200,
  "high",
  "attack",
  "fast",
  "2026-12-26 18:00:00+00",
  "a.webp",
  null,
]

const REMOVED_AT = "2026-12-27 12:00:00+00"

const guga = {
  id: "player_1",
  userId: "user_1",
  name: "Gustavo",
  nickname: "Guga",
  position: "outfield",
  type: "regular",
  status: "active",
  elo: 1200,
  skill: "high",
  fieldPosition: "attack",
  pace: "fast",
  attributesRatedAt: now,
  avatarKey: "a.webp",
  removedAt: null,
}

describe("DrizzlePlayerRepository.findInitialElo (RN-010)", () => {
  it("reads the settings of the group", async () => {
    const { players, queries } = repositoryAnswering(() => [[1350]])

    await expect(players.findInitialElo("group_1")).resolves.toBe(1350)
    expect(queries[0]?.text).toContain(
      `from "group_settings" where "group_settings"."group_id" = $1`
    )
    expect(queries[0]?.params).toEqual(["group_1"])
  })

  it("fails on a group without settings", async () => {
    const { players } = repositoryAnswering(() => [])

    await expect(players.findInitialElo("group_1")).rejects.toThrow("settings")
  })
})

describe("DrizzlePlayerRepository.findGoalkeeperMode (RN-010)", () => {
  it("reads the settings of the group", async () => {
    const { players, queries } = repositoryAnswering(() => [[1200, "none"]])

    await expect(players.findGoalkeeperMode("group_1")).resolves.toBe("none")
    expect(queries[0]?.text).toContain(
      `from "group_settings" where "group_settings"."group_id" = $1`
    )
    expect(queries[0]?.params).toEqual(["group_1"])
  })

  it("fails on a group without settings", async () => {
    const { players } = repositoryAnswering(() => [])

    await expect(players.findGoalkeeperMode("group_1")).rejects.toThrow(
      "settings"
    )
  })
})

describe("DrizzlePlayerRepository.create", () => {
  const defaults = { initialElo: 1200, now }

  it("inserts all at once, in the group, and returns them in the same order", async () => {
    // The answer comes backwards: the order of `returning` is not guaranteed.
    const { players, queries } = repositoryAnswering(({ params }) => {
      const perRow = params.length / 3
      return [2, 1, 0].map((index) => {
        const [id, , name] = params.slice(index * perRow)
        return [id, null, name, ...ROW.slice(3)]
      })
    })

    const created = await players.create(
      "group_1",
      ["Guga", "Lucão", "Zé"].map((name) => newPlayer({ name }, defaults))
    )

    expect(created.map(({ name }) => name)).toEqual(["Guga", "Lucão", "Zé"])
    expect(queries).toHaveLength(1)
    expect(queries[0]?.text).toMatch(/^insert into "player" /)
    expect(
      queries[0]?.params.filter((value) => value === "group_1")
    ).toHaveLength(3)
  })
})

describe("DrizzlePlayerRepository.list (RN-002)", () => {
  it("lists the players of the group", async () => {
    const { players, queries } = repositoryAnswering(() => [ROW])

    await expect(players.list({ groupId: "group_1" })).resolves.toEqual([guga])
    expect(queries[0]?.text).toContain(
      `where "player"."group_id" = $1 order by "player"."name" asc, "player"."id" asc`
    )
    expect(queries[0]?.params).toEqual(["group_1"])
  })

  it("filters by status", async () => {
    const { players, queries } = repositoryAnswering(() => [])

    await players.list({ groupId: "group_1", status: "injured" })

    expect(queries[0]?.text).toContain(
      `where ("player"."group_id" = $1 and "player"."status" = $2)`
    )
    expect(queries[0]?.params).toEqual(["group_1", "injured"])
  })
})

describe("DrizzlePlayerRepository.rate (RN-002, RN-215)", () => {
  const HIGH = { skill: "high", fieldPosition: "attack", pace: "fast" } as const
  const LOW = { skill: "low", fieldPosition: "defense", pace: "slow" } as const
  const ratings = [
    { playerId: "player_3", ...HIGH },
    { playerId: "player_1", ...LOW },
    { playerId: "player_2", ...HIGH },
  ]

  it("locks the rows in a fixed order before writing, all in the group", async () => {
    const { players, queries } = repositoryAnswering(({ text }) =>
      text.startsWith("select")
        ? [
            ["player_1", null],
            ["player_2", null],
            ["player_3", null],
          ]
        : []
    )

    await players.rate("group_1", ratings, now)

    expect(queries.map(({ text }) => text.split(" ")[0])).toEqual([
      "begin",
      "select",
      "update",
      "update",
      "commit",
    ])
    expect(queries[1]?.text).toContain(
      `where ("player"."group_id" = $1 and "player"."id" in ($2, $3, $4)) ` +
        `order by "player"."id" asc for no key update`
    )
    expect(queries[1]?.params[0]).toBe("group_1")
  })

  it("writes only the attributes and the date, once per set of values", async () => {
    const { players, queries } = repositoryAnswering(({ text }) =>
      text.startsWith("select")
        ? [
            ["player_1", null],
            ["player_2", null],
            ["player_3", null],
          ]
        : [ROW]
    )

    await expect(players.rate("group_1", ratings, now)).resolves.toEqual([
      guga,
      guga,
    ])
    const updates = queries.filter(({ text }) => text.startsWith("update"))
    for (const { text } of updates) {
      expect(text).toContain(
        `set "skill" = $1, "field_position" = $2, "pace" = $3, ` +
          `"attributes_rated_at" = $4, "updated_at" = $5 ` +
          `where ("player"."group_id" = $6 and "player"."id" in (`
      )
    }
    expect(updates.map(({ params }) => params)).toEqual([
      [
        ...["high", "attack", "fast", now.toISOString(), expect.any(String)],
        ...["group_1", "player_3", "player_2"],
      ],
      [
        ...["low", "defense", "slow", now.toISOString(), expect.any(String)],
        ...["group_1", "player_1"],
      ],
    ])
  })

  it("writes nothing when the group misses one of the players", async () => {
    const { players, queries } = repositoryAnswering(({ text }) =>
      text.startsWith("select")
        ? [
            ["player_1", null],
            ["player_2", null],
          ]
        : []
    )

    await expect(players.rate("group_1", ratings, now)).resolves.toBeNull()
    expect(queries.some(({ text }) => text.startsWith("update"))).toBe(false)
  })
})

describe("DrizzlePlayerRepository by id (RN-002)", () => {
  const IN_GROUP = `where ("player"."group_id" = $1 and "player"."id" = $2)`
  const verbsOf = (queries: Query[]) =>
    queries.map(({ text }) => text.split(" ")[0])

  const RENAMED = [...ROW.slice(0, 3), "Gu", ...ROW.slice(4)]
  const beforeRenaming = (query: Query) => [
    query.text.startsWith("select") ? RENAMED : ROW,
  ]

  /** When the player was removed comes last in every selection. */
  const answeringPlayer = (removedAt: string | null) =>
    repositoryAnswering(({ text }) => {
      if (!text.startsWith("select")) return [ROW]
      const columns = text.slice(0, text.indexOf(" from ")).split(",").length
      return [[...ROW.slice(0, columns - 1), removedAt]]
    })

  it("finds only inside the group", async () => {
    const { players, queries } = repositoryAnswering(() => [ROW])

    await expect(players.find(ref)).resolves.toEqual(guga)
    expect(queries[0]?.text).toContain(IN_GROUP)
    expect(queries[0]?.params).toEqual(["group_1", "player_1"])
  })

  it("locks the row and updates only what changed, only inside the group", async () => {
    const { players, queries } = repositoryAnswering(beforeRenaming)

    await expect(players.update(ref, { nickname: null })).resolves.toEqual({
      previous: { ...guga, nickname: "Gu" },
      current: guga,
    })
    expect(verbsOf(queries)).toEqual(["begin", "select", "update", "commit"])
    expect(queries[1]?.text).toContain(`${IN_GROUP} for no key update`)
    expect(queries[2]?.text).toContain(
      `set "nickname" = $1, "updated_at" = $2 ` +
        `where ("player"."group_id" = $3 and "player"."id" = $4)`
    )
    expect(queries[2]?.params).toEqual([
      null,
      expect.any(String),
      "group_1",
      "player_1",
    ])
  })

  it("refuses a player removed before the lock (RN-236)", async () => {
    const { players, queries } = answeringPlayer(REMOVED_AT)

    await expect(players.update(ref, { name: "x" })).rejects.toBeInstanceOf(
      PlayerRemovedError
    )
    await expect(players.replaceAvatar(ref, "b.webp")).rejects.toBeInstanceOf(
      PlayerRemovedError
    )
    await expect(
      players.rate(
        "group_1",
        [
          {
            playerId: "player_1",
            skill: "high",
            fieldPosition: "attack",
            pace: "fast",
          },
        ],
        now
      )
    ).rejects.toBeInstanceOf(PlayerRemovedError)
    expect(verbsOf(queries)).not.toContain("update")
  })

  it("updates the player of the account, without touching what did not come", async () => {
    const { players, queries } = repositoryAnswering(beforeRenaming)

    await expect(
      players.updateOwn(
        { groupId: "group_1", userId: "user_1" },
        { name: undefined, nickname: "Guga" }
      )
    ).resolves.toEqual({
      previous: { ...guga, nickname: "Gu" },
      current: guga,
    })

    expect(verbsOf(queries)).toEqual(["begin", "select", "update", "commit"])
    expect(queries[1]?.text).toContain(
      `where ("player"."group_id" = $1 and "player"."user_id" = $2) for no key update`
    )
    expect(queries[1]?.params).toEqual(["group_1", "user_1"])
    expect(queries[2]?.text).toContain(
      `set "nickname" = $1, "updated_at" = $2 ` +
        `where ("player"."group_id" = $3 and "player"."user_id" = $4)`
    )
    expect(queries[2]?.params.slice(2)).toEqual(["group_1", "user_1"])
  })

  it("answers null when the group has no such player", async () => {
    const { players } = repositoryAnswering(() => [])

    await expect(players.find(ref)).resolves.toBeNull()
    await expect(players.update(ref, { name: "x" })).resolves.toBeNull()
    await expect(
      players.updateOwn({ groupId: "g", userId: "u" }, { nickname: null })
    ).resolves.toBeNull()
    await expect(players.replaceAvatar(ref, "b.webp")).resolves.toBeNull()
    await expect(players.delete(ref)).resolves.toBeNull()
  })

  it("locks the row to change the photo and returns the old key (RN-240)", async () => {
    const { players, queries } = repositoryAnswering(({ text }) =>
      text.startsWith("select") ? [["a.webp", null]] : []
    )

    await expect(players.replaceAvatar(ref, "b.webp")).resolves.toEqual({
      previousKey: "a.webp",
    })
    expect(queries.map(({ text }) => text.split(" ")[0])).toEqual([
      "begin",
      "select",
      "update",
      "commit",
    ])
    expect(queries[1]?.text).toContain(`${IN_GROUP} for update`)
    expect(queries[2]?.params).toEqual([
      "b.webp",
      expect.any(String),
      "group_1",
      "player_1",
    ])
  })

  it("deletes only inside the group and returns the photo", async () => {
    const { players, queries } = repositoryAnswering(() => [["a.webp"]])

    await expect(players.delete(ref)).resolves.toEqual({ avatarKey: "a.webp" })
    expect(queries[0]?.text).toContain(`delete from "player" ${IN_GROUP}`)
  })

  it.each([
    "attendance_player_fk",
    "player_injury_player_fk",
    "match_player_player_fk",
    "rotation_move_player_out_fk",
  ])(
    "does not delete who is still in %s: it is history (RN-004)",
    async (constraint) => {
      const { players } = repositoryAnswering(() => {
        throw Object.assign(new Error("violates"), {
          code: "23503",
          constraint,
        })
      })

      await expect(players.delete(ref)).rejects.toBeInstanceOf(
        PlayerHasHistoryError
      )
    }
  )

  it("tells the player that someone asked to join as (RN-231)", async () => {
    const { players } = repositoryAnswering(() => {
      throw Object.assign(new Error("violates"), {
        code: "23503",
        constraint: "group_member_requested_player_fk",
      })
    })

    await expect(players.delete(ref)).rejects.toBeInstanceOf(
      PlayerRequestedError
    )
  })

  it("does not take another failure for history", async () => {
    const { players } = repositoryAnswering(() => {
      throw Object.assign(new Error("timeout"), { code: "57014" })
    })

    await expect(players.delete(ref)).rejects.not.toBeInstanceOf(
      PlayerHasHistoryError
    )
  })
})
