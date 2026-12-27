import { describe, expect, it } from "vitest"
import { groupLimitSchema } from "./group-limit.ts"

describe("groupLimitSchema (RN-175)", () => {
  it("tells whether the account can create a group and is on the waitlist", () => {
    const limit = { canCreate: false, onWaitlist: true }

    expect(groupLimitSchema.parse({ ...limit, ownedGroups: 1 })).toEqual(limit)
  })

  it.each([{}, { canCreate: true }, { canCreate: 1, onWaitlist: false }])(
    "refuses %j",
    (limit) => {
      expect(groupLimitSchema.safeParse(limit).success).toBe(false)
    }
  )
})
