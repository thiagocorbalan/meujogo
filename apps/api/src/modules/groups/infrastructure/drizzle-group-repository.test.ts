import { drizzle } from "drizzle-orm/node-postgres"
import type { Pool } from "pg"
import { describe, expect, it } from "vitest"
import { DATABASE_CASING } from "../../../db/database.js"
import * as schema from "../../../db/schema/index.js"
import { UnauthenticatedError } from "../../../kernel/domain-error.js"
import type { GroupAccess } from "../../../kernel/group-access.js"
import type { OwnerInCreation } from "../application/ports/group-repository.js"
import { GroupsBusyError } from "../domain/create-group-errors.js"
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

const isAccountLock = (text: string) => text.endsWith("for no key update")

/** What the work asks for while the account is held, without what goes around it. */
async function creating<Result>(
  work: (owner: OwnerInCreation) => Promise<Result>,
  answer: (text: string) => unknown[][]
) {
  const { groups, queries } = repositoryAnswering((text) =>
    isAccountLock(text) ? [["user_1"]] : answer(text)
  )
  const outcome = await groups.createAs("user_1", work).then(
    (result) => ({ result, error: undefined }),
    (error: unknown) => ({ result: undefined, error })
  )
  const [begin, timeout, lock, ...rest] = queries
  return { ...outcome, begin, timeout, lock, end: rest.pop(), queries: rest }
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

describe("DrizzleGroupRepository.createAs (RN-175)", () => {
  it("holds the account until the end, before anything else", async () => {
    const { result, begin, timeout, lock, end } = await creating(
      async () => "done",
      () => []
    )

    expect(result).toBe("done")
    expect(begin?.text).toBe("begin")
    expect(timeout?.text).toBe("set local lock_timeout = '1s'")
    expect(lock?.text).toBe(
      `select "id" from "user" where "user"."id" = $1 for no key update`
    )
    expect(lock?.params).toEqual(["user_1"])
    expect(end?.text).toBe("commit")
  })

  it("reads the groups of the account that it holds", async () => {
    const { result, queries } = await creating(
      (owner) => owner.readOwnership(),
      (text) => (text.includes('from "group_member"') ? [[1]] : [])
    )

    expect(result).toEqual({ ownedGroups: 1, maxGroupsOwned: 1 })
    expect(queries.map(({ params }) => params)).toEqual([
      ["user_1", "owner"],
      ["user_1"],
    ])
  })

  it("asks for a new session when the account is gone", async () => {
    const { groups, queries } = repositoryAnswering(() => [])

    await expect(
      groups.createAs("user_1", async () => "done")
    ).rejects.toBeInstanceOf(UnauthenticatedError)
    expect(queries.at(-1)?.text).toBe("rollback")
  })

  it("undoes everything when the work fails", async () => {
    const failure = new Error("refused")
    const { error, end } = await creating(
      () => Promise.reject(failure),
      () => []
    )

    expect(error).toBe(failure)
    expect(end?.text).toBe("rollback")
  })

  it.each([
    ["55P03", true],
    ["57014", false],
  ])("takes the failure %s for a busy account: %s", async (code, isBusy) => {
    const { groups, queries } = repositoryAnswering((text) => {
      if (!isAccountLock(text)) return []
      throw Object.assign(new Error("refused"), { code })
    })

    const error = await groups
      .createAs("user_1", async () => null)
      .catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(Error)
    expect(error instanceof GroupsBusyError).toBe(isBusy)
    expect(queries.at(-1)?.text).toBe("rollback")
  })
})

describe("OwnerInCreation.create (UC-01)", () => {
  it("writes the group and all its parts in one transaction", async () => {
    const { result, queries } = await creating(
      (owner) => owner.create(racha),
      insertingGroup([GROUP_ROW])
    )

    expect(result).toEqual({
      id: "group_1",
      slug: "racha",
      name: "Racha",
      role: "owner",
      emblemKey: "emblem.webp",
      accentColor: "#2F6FD6",
    })

    expect(steps(queries)).toEqual([
      "savepoint sp1",
      `insert into "group"`,
      `read of the old slugs`,
      `insert into "group_settings"`,
      `insert into "season"`,
      `insert into "group_member"`,
      `insert into "player"`,
      `insert into "venue"`,
      "release savepoint sp1",
    ])
  })

  it("saves the values it receives and an active owner (RN-150)", async () => {
    const { queries } = await creating(
      (owner) => owner.create(racha),
      insertingGroup([GROUP_ROW])
    )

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
    const { queries } = await creating(
      (owner) => owner.create({ ...racha, id: "group_1" }),
      insertingGroup([GROUP_ROW])
    )

    expect(insertedValues(queries[1] as Query)).toMatchObject({ id: "group_1" })
  })

  it.each(["group_settings", "season", "group_member", "player", "venue"])(
    "rolls everything back when %s fails",
    async (table) => {
      const { error, end } = await creating(
        (owner) => owner.create(racha),
        (text) => {
          if (text.startsWith(`insert into "${table}"`)) throw new Error("boom")
          return insertingGroup([GROUP_ROW])(text)
        }
      )

      expect(error).toBeInstanceOf(Error)
      expect(end?.text).toBe("rollback")
    }
  )

  it("writes nothing else when the slug or the id is taken (RN-015)", async () => {
    const { result, queries } = await creating(
      (owner) => owner.create(racha),
      insertingGroup([])
    )

    expect(result).toBeNull()
    expect(steps(queries)).toEqual([
      "savepoint sp1",
      `insert into "group"`,
      "rollback to savepoint sp1",
    ])
    expect(queries[1]?.text).toContain("on conflict do nothing")
  })
})

describe("OwnerInCreation.create with an old slug (RN-015)", () => {
  it("undoes the group when its slug is an old address of another", async () => {
    const { result, queries } = await creating(
      (owner) => owner.create(racha),
      (text) =>
        text.includes('from "group_slug_history"')
          ? [["racha"]]
          : insertingGroup([GROUP_ROW])(text)
    )

    expect(result).toBeNull()
    expect(steps(queries)).toEqual([
      "savepoint sp1",
      `insert into "group"`,
      "read of the old slugs",
      "rollback to savepoint sp1",
    ])
    expect(queries[2]?.params).toEqual(["racha"])
  })
})

describe("OwnerInCreation.findOwned", () => {
  it.each(["user_1", null])(
    "tells the owner %s of the group",
    async (owner) => {
      const { result, queries } = await creating(
        (account) => account.findOwned("group_1"),
        () => [[...GROUP_ROW, owner]]
      )

      expect(result).toEqual({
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
    const { result } = await creating(
      (owner) => owner.findOwned("group_1"),
      () => []
    )

    expect(result).toBeNull()
  })
})

describe("OwnerInCreation.findTakenSlugs (RN-015)", () => {
  it("reads the base and its suffixed slugs, current and old", async () => {
    const { result, queries } = await creating(
      (owner) => owner.findTakenSlugs("racha"),
      () => [["racha"], ["racha-2"]]
    )

    expect(result).toEqual(new Set(["racha", "racha-2"]))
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
