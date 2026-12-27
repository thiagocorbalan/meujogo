import { describe, expect, it } from "vitest"
import { decideDeletion, type OwnedGroup } from "./account-deletion.js"

const owned = (name: string, extra: Partial<OwnedGroup> = {}): OwnedGroup => ({
  id: `id-${name}`,
  slug: name.toLowerCase(),
  name,
  isSuspended: false,
  otherActiveMembers: 0,
  ...extra,
})

const refOf = (name: string) => ({
  id: `id-${name}`,
  slug: name.toLowerCase(),
  name,
})

const deciding = (...ownedGroups: OwnedGroup[]) =>
  decideDeletion({ isProtected: false, ownedGroups })

describe("decideDeletion (RN-234, RN-237)", () => {
  it("is free for who owns no group", () => {
    expect(deciding()).toEqual({ outcome: "free" })
  })

  it("asks to pass on a group with another active member", () => {
    expect(deciding(owned("Racha", { otherActiveMembers: 1 }))).toEqual({
      outcome: "must_transfer",
      groups: [refOf("Racha")],
    })
  })

  it("closes a group where nobody else is active", () => {
    expect(deciding(owned("Racha"))).toEqual({
      outcome: "closes_groups",
      groups: [refOf("Racha")],
    })
  })

  it.each([0, 5])(
    "leaves a suspended group alone, with %i other members",
    (otherActiveMembers) => {
      expect(
        deciding(owned("Racha", { isSuspended: true, otherActiveMembers }))
      ).toEqual({ outcome: "free" })
    }
  )

  it("goes through every group, and one to pass on is enough to refuse", () => {
    expect(
      deciding(
        owned("Vazio"),
        owned("Cheio", { otherActiveMembers: 2 }),
        owned("Suspenso", { isSuspended: true, otherActiveMembers: 2 }),
        owned("Outro", { otherActiveMembers: 1 })
      )
    ).toEqual({
      outcome: "must_transfer",
      groups: [refOf("Cheio"), refOf("Outro")],
    })
    expect(deciding(owned("A"), owned("B"))).toEqual({
      outcome: "closes_groups",
      groups: [refOf("A"), refOf("B")],
    })
  })

  it("protects the account before looking at its groups", () => {
    expect(
      decideDeletion({
        isProtected: true,
        ownedGroups: [owned("Racha", { otherActiveMembers: 1 })],
      })
    ).toEqual({ outcome: "protected" })
  })
})
