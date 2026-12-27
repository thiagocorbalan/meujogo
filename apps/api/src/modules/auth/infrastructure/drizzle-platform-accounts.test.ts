import { drizzle } from "drizzle-orm/node-postgres"
import type { Client } from "pg"
import { describe, expect, it } from "vitest"
import { DATABASE_CASING } from "../../../db/database.js"
import * as schema from "../../../db/schema/index.js"
import type { PlatformAccounts } from "../application/ports/platform-accounts.js"
import { EmailAddress } from "../domain/email-address.js"
import { DrizzlePlatformAccountsLock } from "./drizzle-platform-accounts.js"

interface Statement {
  sql: string
  params: unknown[]
}

/** Runs the callback over a client that answers every query with the same rows. */
async function runOver<T>(
  rows: unknown[][],
  run: (accounts: PlatformAccounts) => Promise<T>
) {
  const statements: Statement[] = []
  const client = {
    async query({ text }: { text: string }, params: unknown[] = []) {
      statements.push({ sql: text, params })
      return { rows }
    },
  } as unknown as Client
  const db = drizzle({ client, schema, casing: DATABASE_CASING })
  const result = await new DrizzlePlatformAccountsLock(db).exclusively(run)
  return { result, statements }
}

/** What ran between the lock and the commit. */
const inside = (statements: Statement[]) => statements.slice(2, -1)

describe("DrizzlePlatformAccountsLock", () => {
  it("locks the accounts before the promotion reads them", async () => {
    const { result, statements } = await runOver([], async () => "done")

    expect(result).toBe("done")
    expect(statements.map(({ sql }) => sql)).toEqual([
      "begin",
      'lock table "user" in share row exclusive mode',
      "commit",
    ])
  })

  it.each([
    [[["founder"]], "founder"],
    [[], null],
  ])("finds the account of the address in %o", async (rows, id) => {
    const email = EmailAddress.parse("founder@example.com")

    const { result, statements } = await runOver(rows, (accounts) =>
      accounts.findIdByEmail(email)
    )

    expect(result).toBe(id)
    expect(inside(statements)).toEqual([
      {
        sql: 'select "id" from "user" where "user"."email" = $1',
        params: ["founder@example.com"],
      },
    ])
  })

  it("lists only the superadmins", async () => {
    const { result, statements } = await runOver(
      [["founder"], ["other"]],
      (accounts) => accounts.listSuperadminIds()
    )

    expect(result).toEqual(["founder", "other"])
    expect(inside(statements)).toEqual([
      {
        sql: 'select "id" from "user" where "user"."role" = $1',
        params: ["superadmin"],
      },
    ])
  })

  it("promotes only the account", async () => {
    const { statements } = await runOver([], (accounts) =>
      accounts.makeSuperadmin("founder")
    )

    const [update, ...others] = inside(statements)
    expect(others).toEqual([])
    expect(update?.sql).toMatch(
      /^update "user" set .*"role" = \$\d.* where "user"."id" = \$\d$/
    )
    expect(update?.params).toContain("superadmin")
    expect(update?.params.at(-1)).toBe("founder")
  })

  it("ends only the sessions of the account", async () => {
    const { statements } = await runOver([], (accounts) =>
      accounts.endSessions("founder")
    )

    expect(inside(statements)).toEqual([
      {
        sql: 'delete from "session" where "session"."user_id" = $1',
        params: ["founder"],
      },
    ])
  })
})
