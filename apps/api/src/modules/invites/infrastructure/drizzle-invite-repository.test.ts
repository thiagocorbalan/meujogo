import { describe, expect, it } from "vitest"
import { databaseAnswering } from "../../../testing/fake-database.js"
import { InviteBusyError } from "../domain/invite-errors.js"
import { DrizzleInviteRepository } from "./drizzle-invite-repository.js"

const ANA = { groupId: "group_1", memberId: "member_1", userId: "user_1" }
const EXPIRES_AT = "2027-01-03 12:00:00+00"
const INVITE = { token: "token", expiresAt: new Date("2027-01-03T12:00:00Z") }

function repositoryAnswering(answer: (text: string) => unknown[][]) {
  const { db, queries } = databaseAnswering(answer)
  return { invites: new DrizzleInviteRepository(db), queries }
}

describe("DrizzleInviteRepository readings", () => {
  it("finds the invite of the group", async () => {
    const { invites, queries } = repositoryAnswering(() => [
      ["token", EXPIRES_AT],
    ])

    await expect(invites.findOf("group_1")).resolves.toEqual(INVITE)
    expect(queries[0]?.text).toContain(`where "invite"."group_id" = $1`)
    expect(queries[0]?.params).toEqual(["group_1"])
  })

  it("finds the invite and its group by the whole token", async () => {
    const { invites, queries } = repositoryAnswering(() => [
      [
        EXPIRES_AT,
        "group_1",
        "racha",
        "Racha",
        "emblem.webp",
        "#2E0B57",
        null,
        null,
      ],
    ])

    await expect(invites.findByToken("token")).resolves.toEqual({
      expiresAt: INVITE.expiresAt,
      group: {
        id: "group_1",
        slug: "racha",
        name: "Racha",
        emblemKey: "emblem.webp",
        accentColor: "#2E0B57",
        suspendedAt: null,
        closedAt: null,
      },
    })
    expect(queries[0]?.text).toContain(`where "invite"."token" = $1`)
    expect(queries[0]?.params).toEqual(["token"])
  })

  it("finds nothing by an unknown token", async () => {
    const { invites } = repositoryAnswering(() => [])

    await expect(invites.findByToken("token")).resolves.toBeNull()
  })

  it("lists the players of the group without an account, not removed and without a request", async () => {
    const { invites, queries } = repositoryAnswering(() => [
      ["player_1", "Igor", null, "outfield", null],
    ])

    await expect(invites.listClaimablePlayers("group_1")).resolves.toEqual([
      {
        id: "player_1",
        name: "Igor",
        nickname: null,
        position: "outfield",
        avatarKey: null,
      },
    ])
    expect(queries[0]?.text).toContain(
      `where ("player"."group_id" = $1 and "player"."user_id" is null and "player"."removed_at" is null and not exists ` +
        `(select "id" from "group_member" where "group_member"."requested_player_id" = "player"."id"))`
    )
    expect(queries[0]?.params).toEqual(["group_1"])
  })

  it.each([
    ["the text", [["# Regras", 3]], { contentMd: "# Regras", version: 3 }],
    ["none when they were cleared", [["", 4]], null],
    ["none when they were never written", [], null],
  ])("finds the rules of the group: %s", async (_what, rows, expected) => {
    const { invites, queries } = repositoryAnswering(() => rows)

    await expect(invites.findRules("group_1")).resolves.toEqual(expected)
    expect(queries[0]?.text).toContain(`where "group_rules"."group_id" = $1`)
    expect(queries[0]?.params).toEqual(["group_1"])
  })

  it("reads the participation only of the account in the group", async () => {
    const { invites, queries } = repositoryAnswering((text) =>
      text.includes(`from "group_member"`) ? [["member_1", "active"]] : []
    )

    await expect(invites.findParticipation(ANA)).resolves.toEqual({
      memberId: "member_1",
      status: "active",
      hasPlayer: false,
    })
    expect(queries.map(({ params }) => params)).toEqual([
      ["group_1", "user_1"],
      ["group_1", "user_1"],
    ])
  })
})

describe("DrizzleInviteRepository.replace", () => {
  const answering = (role: unknown[][] = [["admin"]]) =>
    repositoryAnswering((text) =>
      text.includes(`from "group_member"`) ? role : []
    )

  it("locks the account and then the active member, before the invite", async () => {
    const { invites, queries } = answering()

    await invites.replace(ANA, (group) => group.save(INVITE))

    const [begin, timeout, account, member, save, end] = queries
    expect(begin?.text).toBe("begin")
    expect(timeout?.text).toBe("set local lock_timeout = '1s'")
    expect(account?.text).toMatch(/from "user" where .* for key share$/)
    expect(member?.text).toMatch(/for share$/)
    expect(member?.params).toEqual(["group_1", "member_1", "active"])
    expect(save?.text).toMatch(
      /^insert into "invite" .* on conflict \("group_id"\) do update set/
    )
    expect(save?.params).toEqual(
      expect.arrayContaining(["group_1", "token", "user_1"])
    )
    expect(end?.text).toBe("commit")
  })

  it("has no role for who left the group", async () => {
    const { invites } = answering([])

    await expect(
      invites.replace(ANA, async ({ actorRole }) => actorRole)
    ).resolves.toBeNull()
  })

  it.each([
    ["55P03", true],
    ["40P01", true],
    ["57014", false],
  ])("takes the failure %s for a busy invite: %s", async (code, isBusy) => {
    const { invites, queries } = repositoryAnswering((text) => {
      if (!text.startsWith("insert")) return []
      throw Object.assign(new Error("refused"), { code })
    })

    const error = await invites
      .replace(ANA, (group) => group.save(INVITE))
      .catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(Error)
    expect(error instanceof InviteBusyError).toBe(isBusy)
    expect(queries.at(-1)?.text).toBe("rollback")
  })
})
