import { drizzle } from "drizzle-orm/node-postgres"
import type { Pool } from "pg"
import { describe, expect, it } from "vitest"
import { DATABASE_CASING } from "../../../db/database.js"
import * as schema from "../../../db/schema/index.js"
import type { GroupAccess } from "../../../kernel/group-access.js"
import type { NewGroup } from "../domain/group.js"
import { DEFAULT_GROUP_SETTINGS } from "../domain/group-settings.js"
import { openingVenue } from "../domain/opening-venue.js"
import { ownerPlayer } from "../domain/owner-player.js"
import { FREE_PLAN } from "../domain/plan.js"
import { DrizzleGroupRepository } from "./drizzle-group-repository.js"

const racha: NewGroup = {
  name: "Racha",
  slug: "racha",
  ownerId: "user_1",
  plan: FREE_PLAN,
  settings: DEFAULT_GROUP_SETTINGS,
  season: { name: "2026", startsOn: "2026-12-26" },
  ownerPlayer: ownerPlayer("Guga", 1200),
  venue: openingVenue(
    {
      name: null,
      vestSet: [{ name: "Preto", hex: "#1C1426", isDefault: true }],
    },
    1
  ),
}

const access: GroupAccess = {
  groupId: "group_1",
  slug: "racha",
  memberId: "member_1",
  role: "moderator",
}

interface Query {
  text: string
  params: unknown[]
}

function repositoryAnswering(answer: (text: string) => unknown[][]) {
  const queries: Query[] = []
  const client = {
    query: async (query: string | { text: string }, params: unknown[] = []) => {
      const text = typeof query === "string" ? query : query.text
      queries.push({ text, params })
      return { rows: answer(text) }
    },
  }
  const db = drizzle({
    client: client as unknown as Pool,
    schema,
    casing: DATABASE_CASING,
  })
  return { groups: new DrizzleGroupRepository(db), queries }
}

const GROUP_ROW = ["group_1", "racha", "Racha", "emblem.webp", "#2F6FD6"]

function insertingGroup(rows: unknown[][]) {
  return (text: string) => (text.startsWith(`insert into "group" `) ? rows : [])
}

function steps(queries: Query[]) {
  return queries.map(({ text }) => {
    if (text.includes('from "group_slug_history"'))
      return "read of the old slugs"
    return /^insert into "\w+"/.exec(text)?.[0] ?? text
  })
}

/** Pairs each inserted column with its parameter; `default` columns have none. */
function insertedValues({ text, params }: Query) {
  const [, columns = "", values = ""] =
    /\((.*?)\) values \((.*?)\)/.exec(text) ?? []
  const placeholders = values.split(", ")
  return Object.fromEntries(
    columns.split(", ").flatMap((column, index) => {
      const position = /^\$(\d+)$/.exec(placeholders[index] ?? "")?.[1]
      return position
        ? [[column.replaceAll('"', ""), params[Number(position) - 1]]]
        : []
    })
  )
}

describe("DrizzleGroupRepository.create (UC-01)", () => {
  it("writes the group and all its parts in one transaction", async () => {
    const { groups, queries } = repositoryAnswering(insertingGroup([GROUP_ROW]))

    await expect(groups.create(racha)).resolves.toEqual({
      id: "group_1",
      slug: "racha",
      name: "Racha",
      role: "owner",
      emblemKey: "emblem.webp",
      accentColor: "#2F6FD6",
    })

    expect(steps(queries)).toEqual([
      "begin",
      `insert into "group"`,
      `read of the old slugs`,
      `insert into "group_settings"`,
      `insert into "season"`,
      `insert into "group_member"`,
      `insert into "player"`,
      `insert into "venue"`,
      "commit",
    ])
  })

  it("saves the values it receives and an active owner (RN-150)", async () => {
    const { groups, queries } = repositoryAnswering(insertingGroup([GROUP_ROW]))

    await groups.create(racha)

    expect(
      queries
        .filter(({ text }) => text.startsWith("insert"))
        .map(insertedValues)
    ).toEqual([
      {
        name: "Racha",
        slug: "racha",
        plan: "free",
        show_ads: true,
        history_months: null,
        max_players: null,
      },
      {
        group_id: "group_1",
        field_players_per_team: 4,
        max_teams: 3,
        session_duration_min: 60,
        match_duration_min: 10,
        changeover_enabled: false,
        changeover_min: 2,
        goalkeeper_mode: "fixed",
        rotation_mode: "two_in_a_row",
        leftover_policy: "rotate_loser",
        assists_enabled: true,
        draw_mode: "balanced",
        elo_k_factor: 32,
        initial_elo: 1200,
        requires_approval: false,
      },
      {
        group_id: "group_1",
        name: "2026",
        starts_on: "2026-12-26",
        status: "open",
      },
      {
        group_id: "group_1",
        user_id: "user_1",
        role: "owner",
        status: "active",
      },
      {
        group_id: "group_1",
        user_id: "user_1",
        name: "Guga",
        nickname: null,
        position: "outfield",
        type: "regular",
        status: "active",
        elo: 1200,
        skill: "medium",
        field_position: "midfield",
        pace: "medium",
        attributes_rated_at: null,
      },
      {
        group_id: "group_1",
        name: null,
        address: null,
        maps_url: null,
        vest_set: `[{"name":"Preto","hex":"#1C1426","isDefault":true}]`,
        is_default: true,
      },
    ])
  })

  it("uses the id it receives", async () => {
    const { groups, queries } = repositoryAnswering(insertingGroup([GROUP_ROW]))

    await groups.create({ ...racha, id: "group_1" })

    expect(insertedValues(queries[1] as Query)).toMatchObject({ id: "group_1" })
  })

  it.each(["group_settings", "season", "group_member", "player", "venue"])(
    "rolls everything back when %s fails",
    async (table) => {
      const { groups, queries } = repositoryAnswering((text) => {
        if (text.startsWith(`insert into "${table}"`)) throw new Error("boom")
        return insertingGroup([GROUP_ROW])(text)
      })

      await expect(groups.create(racha)).rejects.toThrow()

      expect(steps(queries).at(-1)).toBe("rollback")
      expect(steps(queries)).not.toContain("commit")
    }
  )

  it("writes nothing else when the slug or the id is taken (RN-015)", async () => {
    const { groups, queries } = repositoryAnswering(insertingGroup([]))

    await expect(groups.create(racha)).resolves.toBeNull()

    expect(steps(queries)).toEqual(["begin", `insert into "group"`, "rollback"])
    expect(queries[1]?.text).toContain("on conflict do nothing")
  })
})

describe("DrizzleGroupRepository.create with an old slug (RN-015)", () => {
  it("undoes the group when its slug is an old address of another", async () => {
    const { groups, queries } = repositoryAnswering((text) =>
      text.includes('from "group_slug_history"')
        ? [["racha"]]
        : insertingGroup([GROUP_ROW])(text)
    )

    await expect(groups.create(racha)).resolves.toBeNull()

    expect(steps(queries)).toEqual([
      "begin",
      `insert into "group"`,
      "read of the old slugs",
      "rollback",
    ])
    expect(queries[2]?.params).toEqual(["racha"])
  })
})

describe("DrizzleGroupRepository.findOwned", () => {
  it.each(["user_1", null])(
    "tells the owner %s of the group",
    async (owner) => {
      const { groups, queries } = repositoryAnswering(() => [
        [...GROUP_ROW, owner],
      ])

      await expect(groups.findOwned("group_1")).resolves.toEqual({
        ownerId: owner,
        group: {
          id: "group_1",
          slug: "racha",
          name: "Racha",
          role: "owner",
          emblemKey: "emblem.webp",
          accentColor: "#2F6FD6",
        },
      })
      expect(queries[0]?.text).toContain(
        `left join "group_member" on ("group_member"."group_id" = "group"."id" and "group_member"."role" = $1) where "group"."id" = $2`
      )
      expect(queries[0]?.params).toEqual(["owner", "group_1"])
    }
  )

  it("finds no group", async () => {
    const { groups } = repositoryAnswering(() => [])

    await expect(groups.findOwned("group_1")).resolves.toBeNull()
  })
})

describe("DrizzleGroupRepository.findTakenSlugs (RN-015)", () => {
  it("reads the base and its suffixed slugs, current and old", async () => {
    const { groups, queries } = repositoryAnswering(() => [
      ["racha"],
      ["racha-2"],
    ])

    await expect(groups.findTakenSlugs("racha")).resolves.toEqual(
      new Set(["racha", "racha-2"])
    )
    expect(queries[0]?.text).toContain(
      `where ("group"."slug" = $1 or "group"."slug" like $2)`
    )
    expect(queries[0]?.text).toContain(
      `where ("group_slug_history"."slug" = $3 or "group_slug_history"."slug" like $4)`
    )
    expect(queries[0]?.params).toEqual(["racha", "racha-%", "racha", "racha-%"])
  })
})

describe("DrizzleGroupRepository.listByMember (RN-002)", () => {
  it("lists the groups with the role of the account", async () => {
    const { groups } = repositoryAnswering(() => [
      [...GROUP_ROW, "owner"],
      ["group_2", "fut", "Fut", null, null, "player"],
    ])

    await expect(groups.listByMember("user_1")).resolves.toEqual([
      {
        id: "group_1",
        slug: "racha",
        name: "Racha",
        role: "owner",
        emblemKey: "emblem.webp",
        accentColor: "#2F6FD6",
      },
      {
        id: "group_2",
        slug: "fut",
        name: "Fut",
        role: "player",
        emblemKey: null,
        accentColor: null,
      },
    ])
  })

  it("filters by account and active membership, oldest membership first", async () => {
    const { groups, queries } = repositoryAnswering(() => [])

    await expect(groups.listByMember("user_1")).resolves.toEqual([])

    expect(queries[0]?.text).toContain(
      `from "group_member" inner join "group" on "group_member"."group_id" = "group"."id"`
    )
    expect(queries[0]?.text).toContain(
      `where ("group_member"."user_id" = $1 and "group_member"."status" = $2) ` +
        `order by "group_member"."created_at" asc, "group"."id" asc`
    )
    expect(queries[0]?.params).toEqual(["user_1", "active"])
  })
})

describe("DrizzleGroupRepository.findDetail", () => {
  it("returns the group, the role of the member and the open season (RN-130)", async () => {
    const { groups, queries } = repositoryAnswering(() => [
      [...GROUP_ROW, "season_1", "2026", "2026-12-26"],
    ])

    await expect(groups.findDetail(access)).resolves.toEqual({
      id: "group_1",
      slug: "racha",
      name: "Racha",
      role: "moderator",
      emblemKey: "emblem.webp",
      accentColor: "#2F6FD6",
      season: { id: "season_1", name: "2026", startsOn: "2026-12-26" },
    })
    expect(queries[0]?.text).toContain(
      `from "group" inner join "season" on "season"."group_id" = "group"."id"`
    )
    expect(queries[0]?.text).toContain(
      `where ("group"."id" = $1 and "season"."status" = $2)`
    )
    expect(queries[0]?.params).toEqual(["group_1", "open"])
  })

  it("fails on a group without an open season (RN-130)", async () => {
    const { groups } = repositoryAnswering(() => [])

    await expect(groups.findDetail(access)).rejects.toThrow("open season")
  })
})
