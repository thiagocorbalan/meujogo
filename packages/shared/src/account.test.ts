import { describe, expect, it } from "vitest"
import { accountSchema, ownerMustTransferGroupErrorSchema } from "./account.ts"

const RACHA = {
  id: "3f0c2b1e-8a4d-4c6f-9b7e-1d2a3c4b5e6f",
  slug: "racha-do-bolinha",
  name: "Racha do Bolinha",
}

const account = {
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
