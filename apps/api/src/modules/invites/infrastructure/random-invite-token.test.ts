import { inviteTokenSchema } from "@meujogo/shared"
import { describe, expect, it } from "vitest"
import { randomInviteToken } from "./random-invite-token.js"

describe("randomInviteToken", () => {
  it("fits the contract and never repeats", () => {
    const tokens = Array.from({ length: 200 }, randomInviteToken)

    expect(
      tokens.filter((it) => !inviteTokenSchema.safeParse(it).success)
    ).toEqual([])
    expect(new Set(tokens).size).toBe(200)
  })
})
