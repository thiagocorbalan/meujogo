import { describe, expect, it } from "vitest"
import { UnauthenticatedError } from "../../../kernel/domain-error.js"
import { databaseAnswering } from "../../../testing/fake-database.js"
import type { AccountInDeletion } from "../application/ports/account-repository.js"
import { AccountBusyError } from "../domain/account-errors.js"
import { DrizzleAccountRepository } from "./drizzle-account-repository.js"

const NOW = new Date("2026-12-27T12:00:00Z")
const READS_OWNED = /^select "group"."id".* count\("other"."id"\)/

/** What each reading answers for Ana, who owns one group. */
function usualAnswer(text: string): unknown[][] {
  if (text.includes('from "user"')) return [["ana", "Ana@example.com", "user"]]
  if (READS_OWNED.test(text)) {
    return [["group_1", "racha", "Racha", false, 2]]
  }
  if (/^select "group_id" from "group_member"/.test(text)) return [["group_1"]]
  return []
}

function repositoryAnswering(
  answer: (text: string) => unknown[][] | undefined = () => undefined
) {
  const { db, queries } = databaseAnswering(
    (text) => answer(text) ?? usualAnswer(text)
  )
  return { accounts: new DrizzleAccountRepository(db, () => NOW), queries }
}

async function deleting<Result>(
  work: (account: AccountInDeletion) => Promise<Result>,
  answer?: (text: string) => unknown[][] | undefined
) {
  const { accounts, queries } = repositoryAnswering(answer)
  let lockQueries = 0
  const result = await accounts.delete("ana", async (account) => {
    lockQueries = queries.length
    return work(account)
  })
  return {
    result,
    locks: queries.slice(0, lockQueries),
    queries: queries.slice(lockQueries, -1),
    end: queries.at(-1)?.text,
  }
}

describe("DrizzleAccountRepository.find", () => {
  it.each([
    [[["login_1"]], "google"],
    [[], "email_code"],
  ])("reads the account and how it signs in", async (logins, signInMethod) => {
    const { accounts, queries } = repositoryAnswering((text) => {
      if (text.includes('from "account"')) return logins
      if (text.includes('from "player"')) {
        return [
          ["group_1", "racha", "Racha", "player_1", "Ana", null, "ana.webp"],
        ]
      }
      return undefined
    })

    await expect(accounts.find("ana")).resolves.toEqual({
      id: "ana",
      email: "Ana@example.com",
      signInMethod,
      isProtected: false,
      players: [
        {
          group: { id: "group_1", slug: "racha", name: "Racha" },
          player: {
            id: "player_1",
            name: "Ana",
            nickname: null,
            avatarKey: "ana.webp",
          },
        },
      ],
      ownedGroups: [
        {
          id: "group_1",
          slug: "racha",
          name: "Racha",
          isSuspended: false,
          otherActiveMembers: 2,
        },
      ],
    })
    const [account, login, players, line, owned] = queries
    expect(account).toEqual({
      text: `select "id", "email", "role" from "user" where "user"."id" = $1`,
      params: ["ana"],
    })
    expect(login?.text).toContain(
      `where ("account"."user_id" = $1 and "account"."provider_id" = $2)`
    )
    expect(login?.params).toEqual(["ana", "google", 1])
    expect(players?.text).toContain(
      `inner join "group_member" on ("group_member"."group_id" = "player"."group_id" ` +
        `and "group_member"."user_id" = "player"."user_id" and "group_member"."status" = $1) ` +
        `where ("player"."user_id" = $2 and "group"."closed_at" is null ` +
        `and "group"."suspended_at" is null)`
    )
    expect(players?.params).toEqual(["active", "ana"])
    expect(line?.text).toContain(`where "admin_audit_log"."actor_id" = $1`)
    expect(line?.params).toEqual(["ana", 1])
    expect(owned?.text).toContain(
      `left join "group_member" "other" on ("other"."group_id" = "group"."id" ` +
        `and "other"."status" = $1 and "other"."user_id" <> $2) ` +
        `where ("group_member"."user_id" = $3 and "group_member"."role" = $4 ` +
        `and "group"."closed_at" is null) group by "group"."id"`
    )
    expect(owned?.params).toEqual(["active", "ana", "ana", "owner"])
  })

  it("finds no account that is gone", async () => {
    const { accounts } = repositoryAnswering(() => [])

    await expect(accounts.find("ana")).resolves.toBeNull()
  })

  it.each([
    ["the superadmin", "superadmin", [], true],
    ["who is in the admin log", "user", [["line_1"]], true],
    ["nobody else", "user", [], false],
  ])("protects %s", async (_who, role, lines, isProtected) => {
    const { accounts } = repositoryAnswering((text) => {
      if (text.includes('from "user"')) return [["ana", "a@b.co", role]]
      return text.includes('from "admin_audit_log"') ? lines : undefined
    })

    await expect(accounts.find("ana")).resolves.toMatchObject({ isProtected })
  })
})

describe("DrizzleAccountRepository.delete", () => {
  it("locks in the fixed order, and only then reads who is in the groups", async () => {
    const { result, locks, end } = await deleting(async (account) => ({
      isProtected: account.isProtected,
      ownedGroups: account.ownedGroups,
    }))

    const inOrder = locks.map(({ text, params }) => [text, params])
    expect(inOrder).toEqual([
      ["begin", []],
      ["set local lock_timeout = '1s'", []],
      [`select "id" from "user" where "user"."id" = $1 for update`, ["ana"]],
      [
        `select "id", "email", "role" from "user" where "user"."id" = $1`,
        ["ana"],
      ],
      [
        `select "group_id" from "group_member" ` +
          `where ("group_member"."user_id" = $1 and "group_member"."role" = $2)`,
        ["ana", "owner"],
      ],
      [
        `select "id" from "group_member" ` +
          `where ("group_member"."user_id" = $1 or "group_member"."group_id" in ($2)) ` +
          `order by "group_member"."id" asc for update`,
        ["ana", "group_1"],
      ],
      [
        `select "group_id" from "invite" ` +
          `where ("invite"."created_by" = $1 or "invite"."group_id" in ($2)) ` +
          `order by "invite"."group_id" asc for update`,
        ["ana", "group_1"],
      ],
      [
        `select "group_id" from "group_rules" ` +
          `where ("group_rules"."updated_by" = $1 or "group_rules"."group_id" in ($2)) ` +
          `order by "group_rules"."group_id" asc for update`,
        ["ana", "group_1"],
      ],
      [
        `select "group_id" from "group_settings" ` +
          `where "group_settings"."group_id" in ($1) ` +
          `order by "group_settings"."group_id" asc for update`,
        ["group_1"],
      ],
      [
        expect.stringContaining(`where "admin_audit_log"."actor_id" = $1`),
        ["ana", 1],
      ],
      [expect.stringMatching(READS_OWNED), ["active", "ana", "ana", "owner"]],
    ])
    expect(result).toEqual({
      isProtected: false,
      ownedGroups: [
        {
          id: "group_1",
          slug: "racha",
          name: "Racha",
          isSuspended: false,
          otherActiveMembers: 2,
        },
      ],
    })
    expect(end).toBe("commit")
  })

  it("closes the groups and drops only the requests to join them (RN-238)", async () => {
    const { queries } = await deleting((account) =>
      account.closeGroups(["group_1", "group_2"])
    )

    expect(queries).toHaveLength(2)
    expect(queries[0]?.text).toBe(
      `update "group" set "closed_at" = $1, "updated_at" = $2 where "group"."id" in ($3, $4)`
    )
    expect(queries[0]?.params).toEqual([
      NOW.toISOString(),
      expect.any(String),
      "group_1",
      "group_2",
    ])
    expect(queries[1]?.text).toBe(
      `delete from "group_member" ` +
        `where ("group_member"."group_id" in ($1, $2) and "group_member"."status" = $3)`
    )
    expect(queries[1]?.params).toEqual(["group_1", "group_2", "pending"])
  })

  it("leaves nothing of the person in the players and returns the photos (RN-235)", async () => {
    const { result, queries } = await deleting(
      (account) => account.removePlayers(),
      (text) =>
        text.startsWith('select "avatar_key"')
          ? [["ana.webp"], [null]]
          : undefined
    )

    expect(result).toEqual(["ana.webp"])
    expect(queries).toEqual([
      {
        text:
          `select "avatar_key" from "player" where "player"."user_id" = $1 ` +
          `order by "player"."id" asc for update`,
        params: ["ana"],
      },
      {
        text:
          `update "player" set "user_id" = $1, "name" = $2, "nickname" = $3, ` +
          `"status" = $4, "avatar_key" = $5, "removed_at" = $6, "updated_at" = $7 ` +
          `where "player"."user_id" = $8`,
        params: [
          null,
          "Jogador removido",
          null,
          "inactive",
          null,
          NOW.toISOString(),
          expect.any(String),
          "ana",
        ],
      },
    ])
  })

  it("takes the account out of the log and drops its codes before it goes", async () => {
    const { queries } = await deleting((account) => account.erase())

    expect(queries).toEqual([
      {
        text:
          `update "group_audit_log" set "data" = "group_audit_log"."data" - 'userId' ` +
          `where "group_audit_log"."data" ->> 'userId' = $1`,
        params: ["ana"],
      },
      {
        text:
          `delete from "verification" where ("verification"."identifier" in ($1, $2, $3) ` +
          `or "verification"."value" = $4 or strpos("verification"."value", $5) > 0)`,
        params: [
          "sign-in-otp-ana@example.com",
          "email-verification-otp-ana@example.com",
          "forget-password-otp-ana@example.com",
          "ana",
          `"userId":"ana"`,
        ],
      },
      { text: `delete from "user" where "user"."id" = $1`, params: ["ana"] },
    ])
  })

  it("refuses an account that is gone", async () => {
    const { accounts, queries } = repositoryAnswering(() => [])

    await expect(accounts.delete("ana", async () => null)).rejects.toThrow(
      UnauthenticatedError
    )
    expect(queries.at(-1)?.text).toBe("rollback")
  })

  it.each([
    'update "group" set',
    'delete from "group_member"',
    'update "player"',
    'update "group_audit_log"',
    'delete from "verification"',
    'delete from "user"',
  ])("undoes everything when the database refuses `%s`", async (statement) => {
    const { accounts, queries } = repositoryAnswering((text) => {
      if (text.startsWith(statement)) throw new Error("refused")
      return undefined
    })

    await expect(
      accounts.delete("ana", async (account) => {
        await account.closeGroups(["group_1"])
        await account.removePlayers()
        await account.erase()
      })
    ).rejects.toThrow()
    expect(queries.at(-1)?.text).toBe("rollback")
    expect(queries.map(({ text }) => text)).not.toContain("commit")
  })

  it.each([
    ["55P03", true],
    ["40P01", true],
    ["57014", false],
  ])("takes the failure %s for a busy account: %s", async (code, isBusy) => {
    const { accounts } = repositoryAnswering((text) => {
      if (!text.endsWith("for update")) return undefined
      throw Object.assign(new Error("refused"), { code })
    })

    const error = await accounts
      .delete("ana", async () => null)
      .catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(Error)
    expect(error instanceof AccountBusyError).toBe(isBusy)
  })
})
