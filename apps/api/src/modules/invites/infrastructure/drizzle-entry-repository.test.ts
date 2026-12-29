import { describe, expect, it } from "vitest"
import { UnauthenticatedError } from "../../../kernel/domain-error.js"
import { databaseAnswering } from "../../../testing/fake-database.js"
import type { EntryInProgress } from "../application/ports/entry-repository.js"
import { DrizzleEntryRepository } from "./drizzle-entry-repository.js"

const NINA = { token: "token", userId: "user_1" }
const EXPIRES_AT = "2027-01-03 12:00:00+00"
const GROUP_ROW = ["group_1", "racha", "Racha", null, null, null, EXPIRES_AT]

/** What each reading answers when nobody else is around. */
function usualAnswer(text: string): unknown[][] {
  if (text.includes(`from "user"`)) return [["Nina"]]
  if (/select "group_id" from "invite"/.test(text)) return [["group_1"]]
  if (text.includes(`from "invite"`)) return [["group_1", EXPIRES_AT]]
  if (text.includes(`from "group" `)) return [GROUP_ROW]
  if (/^insert into "(group_member|player)"/.test(text)) return [["new_id"]]
  return []
}

async function entering<Result>(
  work: (entry: EntryInProgress) => Promise<Result>,
  answer: (text: string) => unknown[][] | undefined = () => undefined
) {
  const { db, queries } = databaseAnswering(
    (text) => answer(text) ?? usualAnswer(text)
  )
  let lockQueries = 0
  const result = await new DrizzleEntryRepository(db).enter(
    NINA,
    async (entry) => {
      if (!entry) throw new Error("No entry")
      lockQueries = queries.length
      return work(entry)
    }
  )
  return {
    result,
    locks: queries.slice(0, lockQueries),
    queries: queries.slice(lockQueries, -1),
    end: queries.at(-1),
  }
}

describe("DrizzleEntryRepository.enter", () => {
  it("locks the account, the member and the invite, and only then reads the group", async () => {
    const { result, locks, end } = await entering(
      async ({ accountName, participation, invite }) => ({
        accountName,
        participation,
        invite,
      })
    )

    expect(locks.map(({ text }) => text)).toEqual([
      "begin",
      "set local lock_timeout = '1s'",
      expect.stringMatching(/from "user" where .* for no key update$/),
      expect.stringMatching(/from "invite" where "invite"."token" = \$1$/),
      expect.stringMatching(/from "group_member" where .* for update$/),
      expect.stringMatching(
        /from "invite" where "invite"."token" = \$1 for share$/
      ),
      expect.stringMatching(/from "group" where "group"."id" = \$1$/),
    ])
    expect(locks[4]?.params).toEqual(["group_1", "user_1"])
    expect(result).toEqual({
      accountName: "Nina",
      participation: null,
      invite: {
        expiresAt: new Date("2027-01-03T12:00:00Z"),
        group: {
          id: "group_1",
          slug: "racha",
          name: "Racha",
          emblemKey: null,
          accentColor: null,
          suspendedAt: null,
          closedAt: new Date("2027-01-03T12:00:00Z"),
        },
      },
    })
    expect(end?.text).toBe("commit")
  })

  it("has no invite when the link was replaced while it waited", async () => {
    const { result } = await entering(
      async ({ invite }) => invite,
      (text) => (text.endsWith("for share") ? [] : undefined)
    )
    expect(result).toBeNull()
  })

  it("has no entry for an unknown link", async () => {
    const { db } = databaseAnswering((text) =>
      text.includes(`from "user"`) ? [["Nina"]] : []
    )
    await expect(
      new DrizzleEntryRepository(db).enter(NINA, async (entry) => entry)
    ).resolves.toBeNull()
  })

  it("refuses an account that is gone", async () => {
    const { db } = databaseAnswering(() => [])

    await expect(
      new DrizzleEntryRepository(db).enter(NINA, async () => null)
    ).rejects.toThrow(UnauthenticatedError)
  })
})

describe("what an entry reads of the group", () => {
  it.each<
    [string, (entry: EntryInProgress) => Promise<unknown>, unknown[], unknown]
  >([
    [
      "group_settings",
      (entry) => entry.findSettings(),
      [true, 1500],
      { requiresApproval: true, initialElo: 1500 },
    ],
    ["group_rules", (entry) => entry.findRulesVersion(), ["# Regras", 3], 3],
    ["group_rules", (entry) => entry.findRulesVersion(), ["", 4], null],
  ])("cannot change until the end: %s", async (table, read, row, expected) => {
    const { result, queries } = await entering(read, (text) =>
      text.includes(`from "${table}"`) ? [row] : undefined
    )

    expect(result).toEqual(expected)
    expect(queries).toHaveLength(1)
    expect(queries[0]?.text).toMatch(
      new RegExp(
        `from "${table}" where "${table}"."group_id" = \\$1 for share$`
      )
    )
    expect(queries[0]?.params).toEqual(["group_1"])
  })

  it("has no version in a group that wrote no rules", async () => {
    const { result } = await entering((entry) => entry.findRulesVersion())

    expect(result).toBeNull()
  })
})

describe("the player of an entry", () => {
  it.each([
    ["free", [[null, null]], [], true],
    ["linked to an account", [["user_2", null]], [], false],
    ["removed (RN-236)", [[null, EXPIRES_AT]], [], false],
    ["deleted, or of another group", [], [], false],
    ["requested", [[null, null]], [["member_2"]], false],
  ])(
    "is looked up in the group under the lock: %s",
    async (_what, player, requests, isFree) => {
      const { result, queries } = await entering(
        (entry) => entry.holdPlayer("player_1"),
        (text) => {
          if (text.includes(`from "player"`)) return player
          return text.includes(`"requested_player_id" =`) ? requests : undefined
        }
      )

      expect(result).toBe(isFree)
      expect(queries[0]?.text).toMatch(
        /where \("player"."group_id" = \$1 and "player"."id" = \$2\) for update$/
      )
      expect(queries[0]?.params).toEqual(["group_1", "player_1"])
    }
  )

  it("receives only the account", async () => {
    const { queries } = await entering((entry) => entry.linkPlayer("player_1"))

    expect(queries[0]?.text).toContain(
      `update "player" set "user_id" = $1, "updated_at" = $2 ` +
        `where ("player"."group_id" = $3 and "player"."id" = $4)`
    )
    expect(queries[0]?.params).toEqual([
      "user_1",
      expect.any(String),
      "group_1",
      "player_1",
    ])
  })
})

describe("the membership of an entry", () => {
  it.each<[string, (entry: EntryInProgress) => Promise<string>, unknown[]]>([
    ["a member", (entry) => entry.addMember(), ["active"]],
    [
      "a request for a player",
      (entry) => entry.addRequest({ kind: "existing", playerId: "player_1" }),
      ["pending", "player_1"],
    ],
    [
      "a request of someone new",
      (entry) =>
        entry.addRequest({ kind: "new", name: "Nina", position: "outfield" }),
      ["pending", "Nina", "outfield"],
    ],
  ])(
    "is %s, always as a player, in the place of a declined request",
    async (_what, add, own) => {
      const { result, queries } = await entering(add)

      expect(result).toBe("new_id")
      expect(queries[0]?.text).toMatch(/^delete from "group_member" where/)
      expect(queries[0]?.params).toEqual(["group_1", "user_1", "declined"])
      expect(queries[1]?.text).toMatch(/^insert into "group_member"/)
      expect(queries[1]?.params).toEqual([
        "group_1",
        "user_1",
        "player",
        ...own,
      ])
    }
  )

  it("keeps the acceptance and the version seen", async () => {
    const { queries } = await entering((entry) =>
      entry.acceptRules("member_1", 3)
    )

    expect(queries[0]?.text).toMatch(/^insert into "rules_ack"/)
    expect(queries[0]?.params).toEqual([
      "group_1",
      "member_1",
      3,
      expect.any(String),
    ])
    expect(queries[1]?.text).toMatch(
      /^update "group_member" set "rules_seen_version" = \$1/
    )
    expect(queries[1]?.params).toEqual([
      3,
      expect.any(String),
      "group_1",
      "member_1",
    ])
  })
})
