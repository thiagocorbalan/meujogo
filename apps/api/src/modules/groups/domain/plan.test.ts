import { describe, expect, it } from "vitest"
import { FREE_PLAN } from "./plan.js"

describe("FREE_PLAN (RN-174)", () => {
  it("shows ads and has no limit of history or players", () => {
    expect(FREE_PLAN).toEqual({
      plan: "free",
      showAds: true,
      historyMonths: null,
      maxPlayers: null,
    })
  })
})
