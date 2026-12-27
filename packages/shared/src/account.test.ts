import { describe, expect, it } from "vitest"
import {
  accountSchema,
  deleteAccountRequestSchema,
  ownerMustTransferGroupErrorSchema,
} from "./account.ts"

const RACHA = {
  id: "3f0c2b1e-8a4d-4c6f-9b7e-1d2a3c4b5e6f",
  slug: "racha-do-bolinha",
  name: "Racha do Bolinha",
}

const account = {
  id: "user_1",
  email: "thiago@example.com",
  signInMethod: "google",
  players: [
    {
      group: RACHA,
      player: {
        id: "0b8f6d2a-5c1e-4f7a-8d3b-9e2c1a4f6b7d",
        name: "Thiago",
        nickname: null,
        avatarUrl: "https://api.meujogo.app/uploads/abc.webp",
      },
    },
  ],
  deletion: { outcome: "free" },
}

describe("accountSchema", () => {
  it("accepts an account with a player per group", () => {
    expect(accountSchema.parse(account)).toEqual(account)
  })

  it("accepts an account without any player", () => {
    expect(accountSchema.parse({ ...account, players: [] }).players).toEqual([])
  })

  it("knows the two ways to sign in and no other (S4)", () => {
    const accepts = (signInMethod: string) =>
      accountSchema.safeParse({ ...account, signInMethod }).success

    expect(["google", "email_code", "password"].map(accepts)).toEqual([
      true,
      true,
      false,
    ])
  })

  it.each([
    { outcome: "protected" },
    { outcome: "must_transfer", groups: [RACHA] },
    { outcome: "closes_groups", groups: [RACHA] },
    { outcome: "free" },
  ])("accepts what deleting would do: $outcome (RN-237)", (deletion) => {
    expect(accountSchema.parse({ ...account, deletion }).deletion).toEqual(
      deletion
    )
  })

  it.each([
    { outcome: "must_transfer" },
    { outcome: "closes_groups", groups: [] },
    { outcome: "deleted" },
  ])("rejects %o", (deletion) => {
    expect(accountSchema.safeParse({ ...account, deletion }).success).toBe(
      false
    )
  })
})

describe("ownerMustTransferGroupErrorSchema (RN-237)", () => {
  const refusal = {
    code: "owner_must_transfer_group",
    message:
      "Passe o Racha do Bolinha para outra pessoa antes de excluir a conta.",
    details: { groups: [RACHA] },
  }

  it("tells which groups to pass on", () => {
    expect(ownerMustTransferGroupErrorSchema.parse(refusal)).toEqual(refusal)
  })

  it("refuses another code", () => {
    const other = { ...refusal, code: "superadmin_is_protected" }
    expect(ownerMustTransferGroupErrorSchema.safeParse(other).success).toBe(
      false
    )
  })
})

describe("deleteAccountRequestSchema", () => {
  const confirmed = { accountId: "user_1", closingGroupIds: [RACHA.id] }

  it.each([confirmed, { ...confirmed, closingGroupIds: [] }])(
    "accepts what the screen showed: %j",
    (request) => {
      expect(deleteAccountRequestSchema.parse(request)).toEqual(request)
    }
  )

  it("reads the ids of the groups in any case", () => {
    const closingGroupIds = [RACHA.id.toUpperCase()]

    expect(
      deleteAccountRequestSchema.parse({ ...confirmed, closingGroupIds })
    ).toEqual(confirmed)
  })

  it.each([
    ["nothing", {}],
    ["no body", null],
    ["a list", [confirmed]],
    ["only the account", { accountId: "user_1" }],
    ["only the groups", { closingGroupIds: [] }],
    ["an empty account", { ...confirmed, accountId: "" }],
    ["a huge account", { ...confirmed, accountId: "a".repeat(256) }],
    ["an account that is no text", { ...confirmed, accountId: 1 }],
    ["an address as a group", { ...confirmed, closingGroupIds: ["racha"] }],
  ])("refuses %s", (_what, request) => {
    expect(deleteAccountRequestSchema.safeParse(request).success).toBe(false)
  })

  it("answers a huge list with a single error", () => {
    const { error } = deleteAccountRequestSchema.safeParse({
      ...confirmed,
      closingGroupIds: Array.from({ length: 501 }, () => "racha"),
    })

    expect(error?.issues).toHaveLength(1)
  })
})
