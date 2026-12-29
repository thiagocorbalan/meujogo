import { drizzle } from "drizzle-orm/node-postgres"
import type { Pool } from "pg"
import { describe, expect, it } from "vitest"
import { DATABASE_CASING } from "../../../db/database.js"
import * as schema from "../../../db/schema/index.js"
import { NotFoundError } from "../../../kernel/domain-error.js"
import { RulesBusyError } from "../domain/rules-errors.js"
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

  it("has no rules once they were cleared, and keeps the version seen", async () => {
    const { repository } = repositoryAnswering(() => [
      [2, "", 3, "2026-12-27 12:00:00+00"],
    ])

    await expect(repository.find(PEDRO)).resolves.toEqual({
      rules: null,
      seenVersion: 2,
    })
  })

  it("does not find a member outside the group", async () => {
    const { repository } = repositoryAnswering(() => [])

    await expect(repository.find(PEDRO)).rejects.toThrow(NotFoundError)
  })
})

describe("DrizzleGroupRulesRepository.edit (RN-016)", () => {
  const ANA = { ...PEDRO, userId: "user_1" }

  const answering = (member: unknown[][] = [["admin"]]) =>
    repositoryAnswering((text) => {
      if (text.startsWith("insert")) return [SAVED_ROW]
      if (/^select .* from "group_member"/.test(text)) return member
      return []
    })

  it("locks the account and then the member, and reads the role again", async () => {
    const { repository, queries } = answering()

    await expect(
      repository.edit(ANA, async ({ editorRole }) => editorRole)
    ).resolves.toBe("admin")

    const [begin, timeout, account, member, end] = queries
    expect(begin?.text).toBe("begin")
    expect(timeout?.text).toBe("set local lock_timeout = '1s'")
    expect(account?.text).toMatch(/from "user" where .* for key share$/)
    expect(account?.params).toEqual(["user_1"])
    expect(member?.text).toMatch(
      /^select "role" from "group_member" where \(\("group_member"."group_id" = \$1 and "group_member"."id" = \$2\) and "group_member"."status" = \$3\) for update$/
    )
    expect(member?.params).toEqual(["group_1", "member_1", "active"])
    expect(end?.text).toBe("commit")
  })

  it("has no role for who is no longer in the group", async () => {
    const { repository } = answering([])

    await expect(
      repository.edit(ANA, async ({ editorRole }) => editorRole)
    ).resolves.toBeNull()
  })

  it("raises the version in one statement, and the editor has seen it", async () => {
    const { repository, queries } = answering()

    await expect(
      repository.edit(ANA, (rules) => rules.save("# Regras"))
    ).resolves.toEqual(RULES)

    const [upsert, member, end] = queries.slice(4)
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

  it("clears only rules that have a text, raising the version, and touches nothing else", async () => {
    const { repository, queries } = answering()

    await repository.edit(ANA, (rules) => rules.clear())

    expect(queries).toHaveLength(6)
    const [clear, end] = queries.slice(4)
    expect(clear?.text).toMatch(
      /^update "group_rules" set "content_md" = \$1, "version" = "group_rules"."version" \+ 1, "updated_by" = \$2, "updated_at" = clock_timestamp\(\) where \("group_rules"."group_id" = \$3 and "group_rules"."content_md" <> \$4\)$/
    )
    expect(clear?.params).toEqual(["", "user_1", "group_1", ""])
    expect(end?.text).toBe("commit")
  })

  it("undoes everything when the work fails", async () => {
    const { repository, queries } = answering()
    const failure = new Error("refused")

    await expect(
      repository.edit(ANA, () => Promise.reject(failure))
    ).rejects.toBe(failure)
    expect(queries.at(-1)?.text).toBe("rollback")
  })

  it.each([
    ["55P03", true],
    ["57014", false],
  ])("takes the failure %s for busy rules: %s", async (code, isBusy) => {
    const { repository, queries } = repositoryAnswering((text) => {
      if (!text.endsWith("for update")) return []
      throw Object.assign(new Error("refused"), { code })
    })

    const error = await repository
      .edit(ANA, async () => null)
      .catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(Error)
    expect(error instanceof RulesBusyError).toBe(isBusy)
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
