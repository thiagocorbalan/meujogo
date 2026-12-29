import { describe, expect, it } from "vitest"
import type { z } from "zod"
import {
  groupInviteSchema,
  groupJoinRequestsSchema,
  inviteOptionsSchema,
  inviteTokenSchema,
  invitedGroupSchema,
  joinGroupRequestSchema,
  joinGroupResultSchema,
  joinRequestAnswerSchema,
  myJoinRequestsSchema,
} from "./invites.ts"

const TOKEN = "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_AbCdE"
const GROUP_ID = "3f0c2b1e-8a4d-4c6f-9b7e-1d2a3c4b5e6f"
const PLAYER_ID = "7b9d4e2a-5c1f-4a8b-8e3d-6f0a1b2c3d4e"

const group = {
  name: "Racha do Bolinha",
  emblemUrl: "https://api.meujogo.app/uploads/racha.webp",
  accentColor: "#2E0B57",
}
const player = {
  id: PLAYER_ID,
  name: "Igor",
  nickname: "Igão",
  position: "outfield",
  avatarUrl: null,
}
const HIDDEN_FROM_VISITORS = {
  id: GROUP_ID,
  slug: "racha",
  plan: "free",
  suspendedAt: null,
}

function issuesOf(schema: z.ZodType, value: unknown) {
  return schema
    .safeParse(value)
    .error?.issues.map(({ path, message }) => ({ path, message }))
}

describe("inviteTokenSchema", () => {
  it("accepts 32 random bytes in base64url", () => {
    expect(inviteTokenSchema.safeParse(TOKEN).success).toBe(true)
  })

  it.each([
    "",
    TOKEN.slice(1),
    `${TOKEN}A`,
    `${TOKEN}\n`,
    `${TOKEN.slice(1)}=`,
    `${TOKEN.slice(1)}/`,
    `${TOKEN.slice(1)}\0`,
    null,
    [TOKEN],
  ])("rejects %j", (token) => {
    expect(inviteTokenSchema.safeParse(token).success).toBe(false)
  })
})

describe("groupInviteSchema", () => {
  it("accepts the invite, or none", () => {
    const invite = { token: TOKEN, expiresAt: "2027-01-03T12:00:00.000Z" }

    expect(groupInviteSchema.parse({ invite })).toEqual({ invite })
    expect(groupInviteSchema.parse({ invite: null })).toEqual({ invite: null })
  })
})

describe("invitedGroupSchema", () => {
  it("drops all that a visitor may not see", () => {
    expect(
      invitedGroupSchema.parse({ ...group, ...HIDDEN_FROM_VISITORS })
    ).toEqual(group)
  })
})

describe("inviteOptionsSchema", () => {
  const rules = { contentMd: "# Regras", version: 3 }

  it.each([
    { situation: "visitor", group, players: [player], rules },
    { situation: "visitor", group, players: [], rules: null },
    { situation: "member_without_player", group, players: [player] },
    { situation: "member", group, slug: "racha" },
    { situation: "pending", group, groupId: GROUP_ID },
  ])("accepts $situation", (options) => {
    expect(inviteOptionsSchema.parse(options)).toEqual(options)
  })

  it.each([
    ["member", { slug: "racha" }],
    ["pending", { groupId: GROUP_ID }],
  ])("sends neither players nor rules to %s", (situation, own) => {
    expect(
      inviteOptionsSchema.parse({
        situation,
        group,
        ...own,
        players: [player],
        rules,
      })
    ).toEqual({ situation, group, ...own })
  })

  it("drops from the player and the group what does not leave the API", () => {
    const leaked = {
      ...player,
      userId: null,
      elo: 1200,
      type: "guest",
      status: "inactive",
      skill: "high",
      fieldPosition: "attack",
      pace: "fast",
      hasAccount: false,
    }

    expect(
      inviteOptionsSchema.parse({
        situation: "visitor",
        group: { ...group, ...HIDDEN_FROM_VISITORS },
        players: [leaked],
        rules: { ...rules, updatedBy: "user_1" },
      })
    ).toEqual({ situation: "visitor", group, players: [player], rules })
  })

  it("rejects an unknown situation", () => {
    expect(
      inviteOptionsSchema.safeParse({ situation: "banned", group }).success
    ).toBe(false)
  })
})

describe("joinGroupRequestSchema", () => {
  it.each([
    { choice: { kind: "existing", playerId: PLAYER_ID } },
    {
      choice: { kind: "new", position: "goalkeeper" },
      acceptedRulesVersion: 3,
    },
  ])("accepts %j", (request) => {
    expect(joinGroupRequestSchema.parse(request)).toEqual(request)
  })

  it("reads the id of the player in one spelling", () => {
    expect(
      joinGroupRequestSchema.parse({
        choice: { kind: "existing", playerId: PLAYER_ID.toUpperCase() },
      })
    ).toEqual({ choice: { kind: "existing", playerId: PLAYER_ID } })
  })

  it("drops everything else", () => {
    expect(
      joinGroupRequestSchema.parse({
        choice: {
          kind: "new",
          position: "outfield",
          playerId: PLAYER_ID,
          name: "Outro",
          elo: 3000,
        },
        role: "admin",
        status: "active",
        userId: "other",
      })
    ).toEqual({ choice: { kind: "new", position: "outfield" } })
  })

  it.each([
    [undefined, ["choice"], "Escolha quem é você."],
    [null, ["choice"], "Escolha quem é você."],
    [{ kind: "other" }, ["choice", "kind"], "Escolha quem é você."],
    [
      { kind: "existing", playerId: "1" },
      ["choice", "playerId"],
      "Escolha quem é você.",
    ],
    [
      { kind: "new", position: "bench" },
      ["choice", "position"],
      "Escolha uma das opções.",
    ],
  ])("rejects the choice %j", (choice, path, message) => {
    expect(issuesOf(joinGroupRequestSchema, { choice })).toEqual([
      { path, message },
    ])
  })

  it.each([0, -1, 1.5, "3", null, 2_147_483_648])(
    "rejects the version %j",
    (acceptedRulesVersion) => {
      expect(
        issuesOf(joinGroupRequestSchema, {
          choice: { kind: "new", position: "outfield" },
          acceptedRulesVersion,
        })
      ).toEqual([
        { path: ["acceptedRulesVersion"], message: "Versão inválida." },
      ])
    }
  )
})

describe("joinGroupResultSchema", () => {
  it.each([
    { status: "active", slug: "racha" },
    { status: "pending", groupId: GROUP_ID },
  ])("accepts %j", (result) => {
    expect(joinGroupResultSchema.parse(result)).toEqual(result)
  })

  it("does not tell the address to who waits", () => {
    expect(
      joinGroupResultSchema.parse({
        status: "pending",
        groupId: GROUP_ID,
        slug: "racha",
      })
    ).toEqual({ status: "pending", groupId: GROUP_ID })
  })
})

describe("myJoinRequestsSchema", () => {
  it("shows only the group and the situation", () => {
    const request = { groupId: GROUP_ID, status: "pending", group }

    expect(
      myJoinRequestsSchema.parse({
        requests: [
          {
            ...request,
            id: PLAYER_ID,
            requestedPlayerId: PLAYER_ID,
            group: { ...group, ...HIDDEN_FROM_VISITORS },
          },
          { ...request, status: "declined" },
        ],
      })
    ).toEqual({ requests: [request, { ...request, status: "declined" }] })
  })

  it("has no active request", () => {
    expect(
      myJoinRequestsSchema.safeParse({
        requests: [{ groupId: GROUP_ID, status: "active", group }],
      }).success
    ).toBe(false)
  })
})

describe("groupJoinRequestsSchema", () => {
  const request = {
    id: GROUP_ID,
    accountName: "Igor Souza",
    requestedAt: "2026-12-27T12:00:00.000Z",
  }

  it.each([
    { kind: "existing", player },
    { kind: "new", name: "Igor Souza", position: "goalkeeper" },
  ])("accepts the choice %j", (choice) => {
    const requests = [{ ...request, choice }]
    expect(groupJoinRequestsSchema.parse({ requests })).toEqual({ requests })
  })

  it("drops the account of who asks", () => {
    const choice = { kind: "existing", player }
    expect(
      groupJoinRequestsSchema.parse({
        requests: [
          { ...request, choice, email: "igor@example.com", userId: "user_1" },
        ],
      })
    ).toEqual({ requests: [{ ...request, choice }] })
  })
})

describe("joinRequestAnswerSchema", () => {
  it.each(["active", "declined"])("accepts %s", (status) => {
    expect(joinRequestAnswerSchema.parse({ status })).toEqual({ status })
  })

  it("is never pending", () => {
    expect(
      joinRequestAnswerSchema.safeParse({ status: "pending" }).success
    ).toBe(false)
  })
})
