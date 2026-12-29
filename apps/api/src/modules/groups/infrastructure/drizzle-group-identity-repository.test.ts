import { drizzle } from "drizzle-orm/node-postgres"
import type { Pool } from "pg"
import { describe, expect, it } from "vitest"
import { DATABASE_CASING } from "../../../db/database.js"
import * as schema from "../../../db/schema/index.js"
import type { LockedGroupIdentity } from "../application/ports/group-identity-repository.js"
import { IdentityBusyError } from "../domain/group-identity-errors.js"
import { DrizzleGroupIdentityRepository } from "./drizzle-group-identity-repository.js"

const editor = { groupId: "group_1", memberId: "member_1" }

const ROW = ["group_1", "racha", "Racha", "old.webp", null]
const GROUP = {
  id: "group_1",
  slug: "racha",
  name: "Racha",
  emblemKey: "old.webp",
  accentColor: null,
}

type Answer = (text: string) => unknown[][]

function refusing(code: string): never {
  throw Object.assign(new Error("refused"), { code })
}

async function editing<Result>(
  work: (identity: LockedGroupIdentity) => Promise<Result>,
  answer: Answer = () => []
) {
  const queries: { text: string; params: unknown[] }[] = []
  const query = async (
    input: string | { text: string },
    params: unknown[] = []
  ) => {
    const text = typeof input === "string" ? input : input.text
    queries.push({ text, params })
    const rows = answer(text)
    if (rows.length > 0) return { rows }
    if (text.endsWith("for share")) return { rows: [["admin"]] }
    return { rows: text.endsWith("for no key update") ? [ROW] : [] }
  }
  const db = drizzle({
    client: { query } as unknown as Pool,
    schema,
    casing: DATABASE_CASING,
  })
  const outcome = await new DrizzleGroupIdentityRepository(db)
    .edit(editor, work)
    .then(
      (result) => ({ result, error: undefined }),
      (error: unknown) => ({ result: undefined, error })
    )
  // begin, timeout, member and group come before the work.
  return {
    ...outcome,
    queries,
    ofWork: queries.slice(4, -1),
    end: queries.at(-1)?.text,
  }
}

describe("DrizzleGroupIdentityRepository.edit", () => {
  it("locks the member and then the group, and shows both", async () => {
    const { result, queries, end } = await editing(
      async ({ editorRole, slug }) => ({ editorRole, slug })
    )

    expect(result).toEqual({ editorRole: "admin", slug: "racha" })
    expect(queries[1]?.text).toBe("set local lock_timeout = '1s'")
    expect(queries[2]?.text).toMatch(
      /from "group_member" where \("group_member"."group_id" = \$1 and "group_member"."id" = \$2 and "group_member"."status" = \$3\) for share$/
    )
    expect(queries[2]?.params).toEqual(["group_1", "member_1", "active"])
    expect(queries[3]?.text).toMatch(
      /from "group" where "group"."id" = \$1 for no key update$/
    )
    expect(queries[3]?.params).toEqual(["group_1"])
    expect(end).toBe("commit")
  })

  it("undoes everything when the work fails", async () => {
    const failure = new Error("refused")
    const { error, end } = await editing(() => Promise.reject(failure))

    expect(error).toBe(failure)
    expect(end).toBe("rollback")
  })

  it.each([
    ["55P03", true],
    ["40P01", true],
    ["57014", false],
  ])("takes the failure %s for a busy identity: %s", async (code, isBusy) => {
    const { error, end } = await editing(
      (identity) => identity.takeSlug("fut"),
      (text) => (text.startsWith("update") ? refusing(code) : [])
    )

    expect(error).toBeInstanceOf(Error)
    expect(error instanceof IdentityBusyError).toBe(isBusy)
    expect(end).toBe("rollback")
  })
})

describe("takeSlug (RN-015)", () => {
  it("writes the slug before it reads who reserved it, and keeps the previous one", async () => {
    const { result, ofWork } = await editing((identity) =>
      identity.takeSlug("fut")
    )

    expect(result).toBe(true)
    expect(ofWork.map(({ text }) => text)).toEqual([
      expect.stringMatching(/^update "group" set "slug" = \$1/),
      expect.stringContaining(
        `where ("group_slug_history"."slug" = $1 and "group_slug_history"."group_id" <> $2)`
      ),
      expect.stringMatching(
        /^delete from "group_slug_history" where \("group_slug_history"."group_id" = \$1 and "group_slug_history"."slug" = \$2\)$/
      ),
      expect.stringMatching(/^insert into "group_slug_history"/),
    ])
    expect(ofWork.map(({ params }) => params)).toEqual([
      ["fut", expect.any(String), "group_1"],
      ["fut", "group_1"],
      ["group_1", "fut"],
      ["racha", "group_1"],
    ])
  })

  it("refuses a slug in use", async () => {
    const { result, ofWork } = await editing(
      (identity) => identity.takeSlug("fut"),
      (text) => (text.startsWith("update") ? refusing("23505") : [])
    )

    expect(result).toBe(false)
    expect(ofWork).toHaveLength(1)
  })

  it("refuses a slug that another group has left", async () => {
    const { result, ofWork } = await editing(
      (identity) => identity.takeSlug("fut"),
      (text) =>
        text.startsWith("select") && text.includes("group_slug_history")
          ? [["fut"]]
          : []
    )

    expect(result).toBe(false)
    expect(ofWork).toHaveLength(2)
  })
})

describe("countOldSlugs", () => {
  it("counts only the group", async () => {
    const { result, ofWork } = await editing(
      (identity) => identity.countOldSlugs(),
      (text) => (text.includes("count(*)") ? [["3"]] : [])
    )

    expect(result).toBe(3)
    expect(ofWork[0]?.text).toContain(
      `where "group_slug_history"."group_id" = $1`
    )
    expect(ofWork[0]?.params).toEqual(["group_1"])
  })
})

describe("save", () => {
  it("writes only the fields it receives", async () => {
    const { result, ofWork } = await editing(
      (identity) => identity.save({ accentColor: "#2F6FD6" }),
      (text) =>
        text.startsWith("update") ? [[...ROW.slice(0, 4), "#2F6FD6"]] : []
    )

    expect(result).toEqual({ ...GROUP, accentColor: "#2F6FD6" })
    expect(ofWork[0]?.text).toMatch(
      /^update "group" set "accent_color" = \$1, "updated_at" = \$2 where "group"."id" = \$3/
    )
  })

  it("writes the missing color as null", async () => {
    const { result, ofWork } = await editing(
      (identity) => identity.save({ accentColor: null }),
      (text) => (text.startsWith("update") ? [ROW] : [])
    )

    expect(result).toEqual(GROUP)
    expect(ofWork[0]?.text).toMatch(/^update "group" set "accent_color" = \$1/)
    expect(ofWork[0]?.params).toEqual([null, expect.any(String), "group_1"])
  })

  it("only reads when there is nothing to write", async () => {
    const { result, ofWork } = await editing(
      (identity) => identity.save({}),
      (text) => (text.includes('from "group" where') ? [ROW] : [])
    )

    expect(result).toEqual(GROUP)
    expect(ofWork.map(({ text }) => text)).toEqual([
      expect.stringMatching(/^select/),
    ])
  })
})

describe("replaceEmblem (RN-183)", () => {
  it("writes the new key and answers the previous one", async () => {
    const { result, ofWork } = await editing((identity) =>
      identity.replaceEmblem("new.webp")
    )

    expect(result).toEqual({ previousKey: "old.webp" })
    expect(ofWork[0]?.text).toMatch(/^update "group" set "emblem_key" = \$1/)
    expect(ofWork[0]?.params).toEqual([
      "new.webp",
      expect.any(String),
      "group_1",
    ])
  })

  it("writes null to leave the group without an emblem", async () => {
    const { result, ofWork } = await editing((identity) =>
      identity.replaceEmblem(null)
    )

    expect(result).toEqual({ previousKey: "old.webp" })
    expect(ofWork[0]?.text).toMatch(/^update "group" set "emblem_key" = \$1/)
    expect(ofWork[0]?.params).toEqual([null, expect.any(String), "group_1"])
  })
})
