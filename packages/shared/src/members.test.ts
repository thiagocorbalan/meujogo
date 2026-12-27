import { describe, expect, it } from "vitest"
import type { z } from "zod"
import {
  memberListSchema,
  memberSchema,
  transferOwnershipRequestSchema,
  updateMemberRequestSchema,
} from "./members.ts"

const member = {
  id: "3f0c2b1e-8a4d-4c6f-9b7e-1d2a3c4b5e6f",
  name: "Igor Souza",
  role: "player",
  player: {
    id: "7b9d4e2a-5c1f-4a8b-8e3d-6f0a1b2c3d4e",
    name: "Igor",
    nickname: "Igão",
    avatarUrl: "https://api.meujogo.app/uploads/igor.webp",
  },
}

function issuesOf(schema: z.ZodType, value: unknown) {
  return schema
    .safeParse(value)
    .error?.issues.map(({ path, message }) => ({ path, message }))
}

describe("memberSchema", () => {
  it.each(["owner", "admin", "moderator", "player"])(
    "accepts a member with the role %s",
    (role) => {
      expect(memberSchema.parse({ ...member, role })).toEqual({
        ...member,
        role,
      })
    }
  )

  it("accepts a member without name, nickname and photo", () => {
    const bare = {
      ...member,
      name: null,
      player: { ...member.player, nickname: null, avatarUrl: null },
    }
    expect(memberSchema.parse(bare)).toEqual(bare)
  })

  it("accepts a member without player", () => {
    const unlinked = { ...member, player: null }
    expect(memberListSchema.parse({ members: [member, unlinked] })).toEqual({
      members: [member, unlinked],
    })
  })

  it("drops what does not leave the API", () => {
    expect(
      memberSchema.parse({
        ...member,
        userId: "user_1",
        email: "igor@example.com",
        groupId: "group_1",
        status: "active",
        player: {
          ...member.player,
          userId: "user_1",
          avatarKey: "igor.webp",
          elo: 1000,
          skill: "high",
          fieldPosition: "attack",
          pace: "fast",
        },
      })
    ).toEqual(member)
  })
})

describe("updateMemberRequestSchema", () => {
  it.each(["admin", "moderator", "player"])("accepts the role %s", (role) => {
    expect(updateMemberRequestSchema.parse({ role })).toEqual({ role })
  })

  it.each([
    "owner",
    "Admin",
    " admin",
    "superadmin",
    "",
    null,
    undefined,
    1,
    ["admin"],
    { role: "admin" },
  ])("rejects the role %j", (role) => {
    expect(issuesOf(updateMemberRequestSchema, { role })).toEqual([
      { path: ["role"], message: "Escolha uma das opções." },
    ])
  })

  it("drops everything else", () => {
    expect(
      updateMemberRequestSchema.parse({
        role: "player",
        userId: "other",
        groupId: "other",
        status: "active",
      })
    ).toEqual({ role: "player" })
  })
})

describe("transferOwnershipRequestSchema", () => {
  it("accepts the member", () => {
    expect(
      transferOwnershipRequestSchema.parse({ memberId: member.id, role: "x" })
    ).toEqual({ memberId: member.id })
  })

  it("leaves a malformed id to the API, which answers not found", () => {
    expect(transferOwnershipRequestSchema.parse({ memberId: "1" })).toEqual({
      memberId: "1",
    })
  })

  it.each(["", null, undefined, 1, [member.id], {}])(
    "rejects the member %j",
    (memberId) => {
      expect(issuesOf(transferOwnershipRequestSchema, { memberId })).toEqual([
        { path: ["memberId"], message: "Escolha um membro." },
      ])
    }
  )
})
