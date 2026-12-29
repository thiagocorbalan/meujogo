import { describe, expect, it } from "vitest"
import {
  drawModeSchema,
  goalkeeperModeSchema,
  groupDetailSchema,
  groupListSchema,
  groupPlanSchema,
  groupRoleSchema,
  groupSummarySchema,
  leftoverPolicySchema,
  memberStatusSchema,
  rotationModeSchema,
  seasonStatusSchema,
} from "./groups.ts"

const summary = {
  id: "3f0c2b1e-8a4d-4c6f-9b7e-1d2a3c4b5e6f",
  slug: "racha-do-bolao",
  name: "Racha do Bolão",
  role: "owner",
  emblemUrl: "https://meujogo.app/emblems/racha.png",
  accentColor: "#2E0B57",
}

const detail = {
  ...summary,
  season: {
    id: "7b9d4e2a-5c1f-4a8b-8e3d-6f0a1b2c3d4e",
    name: "2026",
    startsOn: "2026-12-26",
  },
  enabledFlags: ["novo_sorteio"],
}

describe("group enums", () => {
  it.each([
    [
      "role (RN-001)",
      groupRoleSchema,
      ["owner", "admin", "moderator", "player"],
    ],
    ["member status", memberStatusSchema, ["active", "pending", "declined"]],
    ["plan (RN-174)", groupPlanSchema, ["free"]],
    ["season status (RN-130)", seasonStatusSchema, ["open", "closed"]],
    [
      "goalkeeper mode (RN-010)",
      goalkeeperModeSchema,
      ["fixed", "per_team", "none"],
    ],
    [
      "rotation mode (RN-010)",
      rotationModeSchema,
      ["two_in_a_row", "winner_stays"],
    ],
    [
      "leftover policy (RN-010)",
      leftoverPolicySchema,
      ["rotate_loser", "substitution_only", "distribute"],
    ],
    ["draw mode (RN-010)", drawModeSchema, ["random", "balanced"]],
  ])("%s accepts its values and nothing else", (_name, schema, values) => {
    for (const value of values) expect(schema.parse(value)).toBe(value)
    expect(schema.options).toHaveLength(values.length)
    expect(schema.safeParse("unknown").success).toBe(false)
  })
})

describe("groupSummarySchema", () => {
  it("accepts a group with emblem and accent color", () => {
    expect(groupSummarySchema.parse(summary)).toEqual(summary)
  })

  it("accepts a name saved before the maximum existed", () => {
    const old = { ...summary, name: "a".repeat(500) }
    expect(groupSummarySchema.parse(old)).toEqual(old)
  })

  it("accepts a group without emblem and accent color", () => {
    const plain = { ...summary, emblemUrl: null, accentColor: null }
    expect(groupSummarySchema.parse(plain)).toEqual(plain)
  })

  it.each([
    ["role outside the list", { role: "guest" }],
    ["id that is not a uuid", { id: "1" }],
    ["empty slug", { slug: "" }],
    ["empty name", { name: "" }],
    ["emblem that is not a url", { emblemUrl: "racha.png" }],
    ["missing emblem", { emblemUrl: undefined }],
    ["short color", { accentColor: "#FFF" }],
    ["lowercase color", { accentColor: "#2e0b57" }],
    ["color without hash", { accentColor: "2E0B57" }],
    ["missing color", { accentColor: undefined }],
  ])("rejects %s", (_case, change) => {
    expect(
      groupSummarySchema.safeParse({ ...summary, ...change }).success
    ).toBe(false)
  })

  it("drops fields outside the contract", () => {
    expect(
      groupSummarySchema.parse({
        ...summary,
        userId: "user_1",
        email: "thiago@example.com",
      })
    ).toEqual(summary)
  })
})

describe("groupListSchema", () => {
  it("accepts an empty list", () => {
    expect(groupListSchema.parse({ groups: [] })).toEqual({ groups: [] })
  })

  it("accepts a list of groups", () => {
    expect(groupListSchema.parse({ groups: [summary] })).toEqual({
      groups: [summary],
    })
  })

  it("rejects a missing list", () => {
    expect(groupListSchema.safeParse({}).success).toBe(false)
  })
})

describe("groupDetailSchema", () => {
  it("accepts a group with its open season", () => {
    expect(groupDetailSchema.parse(detail)).toEqual(detail)
  })

  it("rejects a group without a season (RN-130)", () => {
    expect(
      groupDetailSchema.safeParse({ ...detail, season: undefined }).success
    ).toBe(false)
  })

  it("rejects a group without the enabled flags (RN-201)", () => {
    expect(
      groupDetailSchema.safeParse({ ...detail, enabledFlags: undefined })
        .success
    ).toBe(false)
  })

  it.each(["26/12/2026", "2026-02-30", "2026-12-26T00:00:00Z"])(
    "rejects the season start %j",
    (startsOn) => {
      expect(
        groupDetailSchema.safeParse({
          ...detail,
          season: { ...detail.season, startsOn },
        }).success
      ).toBe(false)
    }
  )
})
