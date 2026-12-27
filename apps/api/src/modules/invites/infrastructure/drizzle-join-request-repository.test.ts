import { describe, expect, it } from "vitest"
import { databaseAnswering } from "../../../testing/fake-database.js"
import type { AnswerInProgress } from "../application/ports/join-request-repository.js"
import { DrizzleJoinRequestRepository } from "./drizzle-join-request-repository.js"

const REF = {
  groupId: "group_1",
  memberId: "actor",
  userId: "user_actor",
  requestId: "request",
}
const ACTOR = ["actor", "user_actor", "admin", "active", null, null, null]
const REQUEST = [
  "request",
  "user_nina",
  "player",
  "pending",
  "player_1",
  null,
  null,
]
const CREATED_AT = "2026-12-27 12:00:00+00"

async function answering<Result>(
  work: (answer: AnswerInProgress) => Promise<Result>,
  locked: unknown[][] = [ACTOR, REQUEST],
  rows: unknown[][] = []
) {
  const { db, queries } = databaseAnswering((text) =>
    text.endsWith("for no key update") ? locked : rows
  )
  const result = await new DrizzleJoinRequestRepository(db).answer(REF, work)
  const [begin, timeout, accounts, members, ...rest] = queries
  return { result, begin, timeout, accounts, members, queries: rest }
}

describe("DrizzleJoinRequestRepository readings", () => {
  it("reads the pending requests of the group, without the e-mail", async () => {
    const { db, queries } = databaseAnswering(() => [
      [
        "request_1",
        "Nina",
        CREATED_AT,
        null,
        null,
        ...["player_1", "Igor", null, "outfield", null],
      ],
      [
        "request_2",
        "Rui",
        CREATED_AT,
        "Rui",
        "goalkeeper",
        ...[null, null, null, null, null],
      ],
    ])

    await expect(
      new DrizzleJoinRequestRepository(db).listPending("group_1")
    ).resolves.toEqual([
      {
        id: "request_1",
        accountName: "Nina",
        requestedAt: new Date("2026-12-27T12:00:00Z"),
        choice: {
          kind: "existing",
          player: {
            id: "player_1",
            name: "Igor",
            nickname: null,
            position: "outfield",
            avatarKey: null,
          },
        },
      },
      {
        id: "request_2",
        accountName: "Rui",
        requestedAt: new Date("2026-12-27T12:00:00Z"),
        choice: { kind: "new", name: "Rui", position: "goalkeeper" },
      },
    ])
    expect(queries[0]?.text).toContain(
      `where ("group_member"."group_id" = $1 and "group_member"."status" = $2)`
    )
    expect(queries[0]?.params).toEqual(["group_1", "pending"])
    expect(queries[0]?.text).not.toContain("email")
  })

  it("reads only the requests of the person", async () => {
    const { db, queries } = databaseAnswering(() => [
      ["declined", "group_1", "racha", "Racha", null, null, null, null],
    ])

    await expect(
      new DrizzleJoinRequestRepository(db).listOf("user_nina")
    ).resolves.toEqual([
      {
        status: "declined",
        group: {
          id: "group_1",
          slug: "racha",
          name: "Racha",
          emblemKey: null,
          accentColor: null,
          suspendedAt: null,
          closedAt: null,
        },
      },
    ])
    expect(queries[0]?.text).toContain(
      `where ("group_member"."user_id" = $1 and "group_member"."status" <> $2)`
    )
    expect(queries[0]?.params).toEqual(["user_nina", "active"])
  })
})

describe("DrizzleJoinRequestRepository.answer", () => {
  it("locks the accounts and then the two members, always in the same order", async () => {
    const { result, begin, timeout, accounts, members, queries } =
      await answering(async ({ actorRole, request }) => ({
        actorRole,
        request,
      }))

    expect(result).toEqual({
      actorRole: "admin",
      request: {
        id: "request",
        userId: "user_nina",
        status: "pending",
        choice: { kind: "existing", playerId: "player_1" },
      },
    })
    expect(begin?.text).toBe("begin")
    expect(timeout?.text).toBe("set local lock_timeout = '1s'")
    expect(accounts?.text).toMatch(/order by "user"."id" asc for key share$/)
    expect(accounts?.params).toEqual(["user_actor", "group_1", "request"])
    expect(members?.text).toMatch(
      /where \("group_member"."group_id" = \$1 and "group_member"."id" in \(\$2, \$3\)\) order by "group_member"."id" asc for no key update$/
    )
    expect(members?.params).toEqual(["group_1", "actor", "request"])
    expect(queries.at(-1)?.text).toBe("commit")
  })

  it.each([
    ["pending", { kind: "new", name: "Nina", position: "outfield" }],
    ["active", null],
    ["declined", null],
  ])("reads the choice of a request that is %s", async (status, choice) => {
    const own =
      status === "pending" ? [null, "Nina", "outfield"] : [null, null, null]
    const { result } = await answering(
      async ({ request }) => request,
      [["request", "user_nina", "player", status, ...own]]
    )

    expect(result).toMatchObject({ status, choice })
  })

  it("has no role for who is not active, and no request that is not there", async () => {
    const { result } = await answering(
      async ({ actorRole, request }) => ({ actorRole, request }),
      [["actor", "user_actor", "admin", "declined", null, null, null]]
    )
    expect(result).toEqual({ actorRole: null, request: null })
  })

  it.each([
    [[["player_1"]], true],
    [[], false],
  ])(
    "links only a player of the group without an account, never a removed one",
    async (rows, isLinked) => {
      const { result, queries } = await answering(
        (answer) => answer.linkPlayer("player_1", "user_nina"),
        undefined,
        rows
      )

      expect(result).toBe(isLinked)
      expect(queries[0]?.text).toContain(
        `where (("player"."group_id" = $3 and "player"."id" = $4) and "player"."user_id" is null and "player"."removed_at" is null)`
      )
      expect(queries[0]?.params).toEqual([
        "user_nina",
        expect.any(String),
        "group_1",
        "player_1",
      ])
    }
  )

  it("closes the request and lets go of the player in one statement", async () => {
    const { queries } = await answering((answer) =>
      answer.close("request", "declined")
    )

    expect(queries).toHaveLength(2)
    expect(queries[1]?.text).toBe("commit")
    expect(queries[0]?.text).toContain(
      `update "group_member" set "status" = $1, "requested_player_id" = $2, ` +
        `"requested_name" = $3, "requested_position" = $4, "updated_at" = $5 ` +
        `where ("group_member"."group_id" = $6 and "group_member"."id" = $7)`
    )
    expect(queries[0]?.params).toEqual([
      "declined",
      null,
      null,
      null,
      expect.any(String),
      "group_1",
      "request",
    ])
  })
})
