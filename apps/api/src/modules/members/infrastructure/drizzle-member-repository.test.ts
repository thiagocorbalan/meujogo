import { drizzle } from "drizzle-orm/node-postgres"
import type { Pool } from "pg"
import { describe, expect, it } from "vitest"
import { DATABASE_CASING } from "../../../db/database.js"
import * as schema from "../../../db/schema/index.js"
import type { MembersInAction } from "../application/ports/member-repository.js"
import { MembersBusyError } from "../domain/member-errors.js"
import { DrizzleMemberRepository } from "./drizzle-member-repository.js"

const PLAYER = ["player_1", "Igor", "Igão", "igor.webp"]
const ROW = ["member_1", "Igor Souza", "player", ...PLAYER]

const igor = {
  id: "member_1",
  accountName: "Igor Souza",
  role: "player",
  player: {
    id: "player_1",
    name: "Igor",
    nickname: "Igão",
    avatarKey: "igor.webp",
  },
}

const REF = { groupId: "group_1", actorId: "actor", targetId: "target" }
const LOCKED = [
  ["actor", "user_actor", "admin"],
  ["target", "user_target", "player"],
]

const READS_ACCOUNTS = 'select "id", "user_id" from "group_member"'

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
  return { members: new DrizzleMemberRepository(db), queries }
}

async function acting<Result>(
  work: (members: MembersInAction) => Promise<Result>,
  answer: (text: string) => unknown[][] = () => [ROW],
  locked: unknown[][] = LOCKED
) {
  const { members, queries } = repositoryAnswering((text) => {
    if (text.endsWith("for update")) return locked
    if (text.includes('from "user"')) return [["user_actor"]]
    return text.startsWith(READS_ACCOUNTS) ? locked : answer(text)
  })
  const outcome = await members.act(REF, work).then(
    (result) => ({ result, error: undefined }),
    (error: unknown) => ({ result: undefined, error })
  )
  const [begin, timeout, read, account, lock, ...rest] = queries
  const locks = { read, account, lock }
  return {
    ...outcome,
    begin,
    timeout,
    ...locks,
    end: rest.pop(),
    queries: rest,
  }
}

describe("DrizzleMemberRepository.list (RN-002)", () => {
  it("lists the active members of the group, with the player of the account in it", async () => {
    const { members, queries } = repositoryAnswering(() => [ROW])

    await expect(members.list("group_1")).resolves.toEqual([igor])
    expect(queries[0]?.text).toContain(
      `left join "player" on ("player"."group_id" = "group_member"."group_id" ` +
        `and "player"."user_id" = "group_member"."user_id") ` +
        `where ("group_member"."group_id" = $1 and "group_member"."status" = $2)`
    )
    expect(queries[0]?.params).toEqual(["group_1", "active"])
    expect(queries[0]?.text).not.toContain("email")
  })

  it("answers null for the player of who has none", async () => {
    const row = ["member_1", "Igor", "player", null, null, null, null]
    const { members } = repositoryAnswering(() => [row])

    await expect(members.list("group_1")).resolves.toEqual([
      { id: "member_1", accountName: "Igor", role: "player", player: null },
    ])
  })
})

describe("DrizzleMemberRepository.act", () => {
  it("locks the account of the actor, which the log refers to, and then the two active members in a fixed order", async () => {
    const { result, begin, timeout, account, lock, end } = await acting(
      async ({ actor, target }) => ({ actor, target })
    )

    expect(result).toEqual({
      actor: { id: "actor", userId: "user_actor", role: "admin" },
      target: { id: "target", userId: "user_target", role: "player" },
    })
    expect(begin?.text).toBe("begin")
    expect(timeout?.text).toBe("set local lock_timeout = '1s'")
    expect(account?.text).toMatch(/from "user" .* for key share$/)
    expect(account?.params).toEqual(["user_actor"])
    expect(lock?.text).toMatch(
      /from "group_member" where \(\("group_member"."group_id" = \$1 and "group_member"."status" = \$2\) and "group_member"."id" in \(\$3, \$4\)\) order by "group_member"."id" asc for update$/
    )
    expect(lock?.params).toEqual(["group_1", "active", "actor", "target"])
    expect(end?.text).toBe("commit")
  })

  it.each([
    ["the actor", LOCKED.slice(1), "actor"],
    ["the target", LOCKED.slice(0, 1), "target"],
  ] as const)("answers null for %s who left", async (_who, locked, side) => {
    const { result } = await acting(
      async (members) => members[side],
      undefined,
      [...locked]
    )

    expect(result).toBeNull()
  })

  it("undoes everything when the work fails", async () => {
    const failure = new Error("refused")
    const { error, end } = await acting(() => Promise.reject(failure))

    expect(error).toBe(failure)
    expect(end?.text).toBe("rollback")
  })

  it.each([
    ["55P03", true],
    ["40P01", true],
    ["57014", false],
  ])("takes the failure %s for busy members: %s", async (code, isBusy) => {
    const { members, queries } = repositoryAnswering((text) => {
      if (!text.endsWith("for update")) return []
      throw Object.assign(new Error("refused"), { code })
    })

    const error = await members
      .act(REF, async () => null)
      .catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(Error)
    expect(error instanceof MembersBusyError).toBe(isBusy)
    expect(queries.at(-1)?.text).toBe("rollback")
  })

  it("finds only inside the group", async () => {
    const { result, queries } = await acting((members) =>
      members.find("target")
    )

    expect(result).toEqual(igor)
    expect(queries[0]?.text).toContain(
      `where (("group_member"."group_id" = $1 and "group_member"."status" = $2) ` +
        `and "group_member"."id" = $3)`
    )
    expect(queries[0]?.params).toEqual(["group_1", "active", "target"])
  })

  it("changes the role only inside the group", async () => {
    const { queries } = await acting((members) =>
      members.changeRole("target", "admin")
    )

    expect(queries[0]?.text).toContain(
      `update "group_member" set "role" = $1, "updated_at" = $2 ` +
        `where ("group_member"."group_id" = $3 and "group_member"."id" = $4)`
    )
    expect(queries[0]?.params).toEqual([
      "admin",
      expect.any(String),
      "group_1",
      "target",
    ])
  })

  it("deletes only inside the group", async () => {
    const { queries } = await acting((members) => members.delete("target"))

    expect(queries[0]?.text).toBe(
      `delete from "group_member" ` +
        `where ("group_member"."group_id" = $1 and "group_member"."id" = $2)`
    )
    expect(queries[0]?.params).toEqual(["group_1", "target"])
  })

  it.each([
    [[["player_1"]], "player_1"],
    [[], null],
  ])(
    "empties the account of the player only in the group (RN-154)",
    async (rows, playerId) => {
      const { result, queries } = await acting(
        (members) => members.unlinkPlayer("user_target"),
        () => rows
      )

      expect(result).toBe(playerId)
      expect(queries[0]?.text).toContain(
        `update "player" set "user_id" = $1, "updated_at" = $2 ` +
          `where ("player"."group_id" = $3 and "player"."user_id" = $4)`
      )
      expect(queries[0]?.params).toEqual([
        null,
        expect.any(String),
        "group_1",
        "user_target",
      ])
    }
  )

  it("logs in the group, signed by the account of the actor", async () => {
    const data = { userId: "user_target", playerId: "player_1" }
    const { queries } = await acting((members) =>
      members.record({ action: "player_unlinked", targetId: "target", data })
    )

    expect(queries[0]?.text).toMatch(/^insert into "group_audit_log" /)
    expect(queries[0]?.params).toEqual([
      "group_1",
      "user_actor",
      "player_unlinked",
      "target",
      JSON.stringify(data),
    ])
  })
})

describe("DrizzleMemberRepository.transfer (RN-233)", () => {
  const isAccount = (text: string) => text.includes('from "user"')
  const ACCOUNTS = [
    ["actor", "user_actor"],
    ["target", "user_target"],
  ]

  function transferring(
    accounts: unknown[][] = ACCOUNTS,
    answer: (text: string) => unknown[][] = () => []
  ) {
    return repositoryAnswering((text) => {
      if (text.endsWith("for update")) return LOCKED
      if (isAccount(text)) return [["user"]]
      if (text.startsWith(READS_ACCOUNTS)) {
        return accounts
      }
      return answer(text)
    })
  }

  it("holds the accounts before the members", async () => {
    const { members, queries } = transferring()

    await expect(
      members.transfer(REF, async ({ actor, target }) => [
        actor?.userId,
        target?.userId,
      ])
    ).resolves.toEqual(["user_actor", "user_target"])

    const [begin, timeout, read, target, actor, parties, end] = queries
    expect(begin?.text).toBe("begin")
    expect(timeout?.text).toBe("set local lock_timeout = '1s'")
    expect(read?.params).toEqual(["group_1", "active", "actor", "target"])
    expect(target?.text).toMatch(/from "user" .* for no key update$/)
    expect(target?.params).toEqual(["user_target"])
    expect(actor?.text).toMatch(/from "user" .* for key share$/)
    expect(actor?.params).toEqual(["user_actor"])
    expect(parties?.text).toMatch(/from "group_member" .* for update$/)
    expect(end?.text).toBe("commit")
  })

  it("reads what the target owns, only after the locks", async () => {
    const { members, queries } = transferring(ACCOUNTS, (text) =>
      text.includes("count(*)") ? [[1]] : []
    )

    await expect(
      members.transfer(REF, (transfer) => transfer.readTargetOwnership())
    ).resolves.toEqual({ ownedGroups: 1, maxGroupsOwned: 1 })

    const last = queries.findLastIndex(({ text }) => / for /.test(text))
    expect(queries[last + 1]?.text).toContain("count(*)")
    expect(queries[last + 1]?.params).toEqual(["user_target", "owner"])
  })

  it("answers null for a target whose account was not held", async () => {
    const { members } = transferring(ACCOUNTS.slice(0, 1))

    await expect(
      members.transfer(REF, async ({ target }) => target)
    ).resolves.toBeNull()
  })

  it.each(["for no key update", "for key share", "for update"])(
    "takes a long wait %s for busy members",
    async (lock) => {
      const { members, queries } = repositoryAnswering((text) => {
        if (text.endsWith(lock)) {
          throw Object.assign(new Error("refused"), { code: "55P03" })
        }
        return isAccount(text) ? [["user"]] : ACCOUNTS
      })

      await expect(
        members.transfer(REF, async () => null)
      ).rejects.toBeInstanceOf(MembersBusyError)
      expect(queries.at(-1)?.text).toBe("rollback")
    }
  )
})
