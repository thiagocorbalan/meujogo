import { drizzle } from "drizzle-orm/node-postgres"
import type { Pool } from "pg"
import { describe, expect, it } from "vitest"
import { DATABASE_CASING } from "../../../db/database.js"
import * as schema from "../../../db/schema/index.js"
import { NotFoundError } from "../../../kernel/domain-error.js"
import { DrizzleGroupRulesRepository } from "./drizzle-group-rules-repository.js"

const PEDRO = { groupId: "group_1", memberId: "member_1" }
const SAVED_ROW = ["# Regras", 3, "2026-12-27 12:00:00+00"]
const RULES = {
  contentMd: "# Regras",
  version: 3,
  updatedAt: new Date("2026-12-27T12:00:00Z"),
}

function repositoryAnswering(answer: (text: string) => unknown[][]) {
  const queries: { text: string; params: unknown[] }[] = []
  const query = async (
    input: string | { text: string },
    params: unknown[] = []
  ) => {
    const text = typeof input === "string" ? input : input.text
    queries.push({ text, params })
    return { rows: answer(text) }
  }
  const db = drizzle({
    client: { query } as unknown as Pool,
    schema,
    casing: DATABASE_CASING,
  })
  return { repository: new DrizzleGroupRulesRepository(db), queries }
}

describe("DrizzleGroupRulesRepository.find (RN-002)", () => {
  it("reads the rules of the group with the version the member saw", async () => {
    const { repository, queries } = repositoryAnswering(() => [
      [2, ...SAVED_ROW],
    ])

    await expect(repository.find(PEDRO)).resolves.toEqual({
      rules: RULES,
      seenVersion: 2,
    })
    expect(queries).toHaveLength(1)
    expect(queries[0]?.text).toContain(
      `from "group_member" left join "group_rules" on "group_rules"."group_id" = "group_member"."group_id" ` +
        `where ("group_member"."group_id" = $1 and "group_member"."id" = $2)`
    )
    expect(queries[0]?.params).toEqual(["group_1", "member_1"])
  })

  it("has no rules in a group that did not write them", async () => {
    const { repository } = repositoryAnswering(() => [[null, null, null, null]])

    await expect(repository.find(PEDRO)).resolves.toEqual({
      rules: null,
      seenVersion: null,
    })
  })

  it("does not find a member outside the group", async () => {
    const { repository } = repositoryAnswering(() => [])

    await expect(repository.find(PEDRO)).rejects.toThrow(NotFoundError)
  })
})

describe("DrizzleGroupRulesRepository.save (RN-016)", () => {
  const change = { contentMd: "# Regras", userId: "user_1" }

  const answering = (missing?: string) =>
    repositoryAnswering((text) => {
      if (missing && text.includes(missing)) return []
      if (text.startsWith("insert")) return [SAVED_ROW]
      return [["any"]]
    })

  it("raises the version in one statement, and the saver has seen it", async () => {
    const { repository, queries } = answering()

    await expect(repository.save(PEDRO, change)).resolves.toEqual(RULES)

    const [begin, account, upsert, member, end] = queries
    expect(begin?.text).toBe("begin")
    expect(account?.text).toMatch(/from "user" where .* for key share$/)
    expect(account?.params).toEqual(["user_1"])
    expect(upsert?.text).toMatch(
      /^insert into "group_rules" .* on conflict \("group_id"\) do update set .*"version" = "group_rules"."version" \+ 1/
    )
    expect(upsert?.params).toEqual(
      expect.arrayContaining(["group_1", "# Regras", 1, "user_1"])
    )
    expect(member?.text).toMatch(
      /^update "group_member" set "rules_seen_version" = \$1, .* where \("group_member"."group_id" = \$3 and "group_member"."id" = \$4\)/
    )
    expect(member?.params).toEqual([
      3,
      expect.any(String),
      "group_1",
      "member_1",
    ])
    expect(end?.text).toBe("commit")
  })

  it.each([
    ["account", `from "user"`],
    ["member", `update "group_member"`],
  ])("saves nothing when the %s is gone", async (_name, missing) => {
    const { repository, queries } = answering(missing)

    await expect(repository.save(PEDRO, change)).rejects.toThrow(NotFoundError)
    expect(queries.at(-1)?.text).toBe("rollback")
  })
})

describe("DrizzleGroupRulesRepository.markSeen (RN-017)", () => {
  it("stops at the current version and never goes back", async () => {
    const { repository, queries } = repositoryAnswering(() => [])

    await repository.markSeen(PEDRO, 9)

    expect(queries).toHaveLength(1)
    const [{ text, params } = { text: "", params: [] }] = queries
    expect(text).toMatch(
      /^update "group_member" set "rules_seen_version" = least\(\$1::integer, "group_rules"."version"\)/
    )
    expect(text).toContain(
      `from "group_rules" where ("group_member"."group_id" = $3 and "group_member"."id" = $4 ` +
        `and "group_rules"."group_id" = "group_member"."group_id" ` +
        `and coalesce("group_member"."rules_seen_version", 0) < least($5::integer, "group_rules"."version"))`
    )
    expect(params).toEqual([9, expect.any(String), "group_1", "member_1", 9])
  })
})
