import { describe, expect, it } from "vitest"
import { GetGroupLimit } from "./get-group-limit.js"
import { JoinProWaitlist } from "./join-pro-waitlist.js"
import type { AccountPlanRepository } from "./ports/account-plan-repository.js"

class FakeAccountPlans implements AccountPlanRepository {
  readonly owned = new Map<string, number>()
  readonly waitlist = new Set<string>()

  async readOwnership(userId: string) {
    return { ownedGroups: this.owned.get(userId) ?? 0, maxGroupsOwned: 1 }
  }

  async isOnWaitlist(userId: string) {
    return this.waitlist.has(userId)
  }

  async joinWaitlist(userId: string) {
    this.waitlist.add(userId)
  }
}

describe("GetGroupLimit (RN-175)", () => {
  it.each([
    [0, true],
    [1, false],
  ])("tells who owns %i whether they can create: %s", async (owned, can) => {
    const plans = new FakeAccountPlans()
    plans.owned.set("ana", owned)

    await expect(new GetGroupLimit(plans).execute("ana")).resolves.toEqual({
      canCreate: can,
      onWaitlist: false,
    })
  })
})

describe("JoinProWaitlist (RN-175)", () => {
  it("puts only that account on the waitlist, even one that can still create", async () => {
    const plans = new FakeAccountPlans()

    await new JoinProWaitlist(plans).execute("ana")
    await new JoinProWaitlist(plans).execute("ana")

    const limit = new GetGroupLimit(plans)
    expect(await limit.execute("ana")).toEqual({
      canCreate: true,
      onWaitlist: true,
    })
    expect(await limit.execute("bia")).toMatchObject({ onWaitlist: false })
  })
})
