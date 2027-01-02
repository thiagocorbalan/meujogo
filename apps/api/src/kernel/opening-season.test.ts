import { describe, expect, it } from "vitest"
import { openingSeason } from "./opening-season.js"

describe("openingSeason (RN-130)", () => {
  it.each([
    ["2026-07-04T15:00:00Z", { name: "2026", startsOn: "2026-07-04" }],
    ["2027-01-01T01:00:00Z", { name: "2026", startsOn: "2026-12-31" }],
    ["2027-01-01T04:00:00Z", { name: "2027", startsOn: "2027-01-01" }],
  ])("at %s uses the year and the day of São Paulo", (now, season) => {
    expect(openingSeason(new Date(now))).toEqual(season)
  })
})
