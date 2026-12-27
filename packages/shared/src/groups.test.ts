import { describe, expect, it } from "vitest"
import {
  createGroupRequestSchema,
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

describe("createGroupRequestSchema", () => {
  it("trims the name", () => {
    expect(createGroupRequestSchema.parse({ name: "  Racha do Zé  " })).toEqual(
      {
        name: "Racha do Zé",
      }
    )
  })

  it.each([
    ["a\u0000b", "a b"],
    ["a\r\n\tb", "a b"],
    ["\u0000Racha\u0085", "Racha"],
  ])("turns the control characters of %j into a space", (name, clean) => {
    expect(createGroupRequestSchema.parse({ name })).toEqual({ name: clean })
  })

  it.each(["⚽", "👨‍👩‍👧‍👦", "🏴‍☠️ Piratas", "❤️", "Os  Primos"])(
    "keeps %j as it is",
    (name) => {
      expect(createGroupRequestSchema.parse({ name })).toEqual({ name })
    }
  )

  it.each(["a".repeat(40), "🔥".repeat(40)])(
    "accepts 40 characters, not counting the spaces around: %s",
    (name) => {
      expect(createGroupRequestSchema.parse({ name: `  ${name}  ` })).toEqual({
        name,
      })
    }
  )

  it.each(["a".repeat(41), "🔥".repeat(41), "a".repeat(1_000_000)])(
    "rejects a name over 40 characters with a single message",
    (name) => {
      const issues = createGroupRequestSchema.safeParse({ name }).error?.issues
      expect(issues?.map(({ path, message }) => ({ path, message }))).toEqual([
        {
          path: ["name"],
          message: "O nome do grupo tem no máximo 40 caracteres.",
        },
      ])
    }
  )

  it.each([
    ["empty", { name: "" }],
    ["only spaces", { name: "   " }],
    ["only a NUL", { name: "\u0000" }],
    ["only a control character", { name: "\u0007" }],
    ["only a zero-width space", { name: "\u200b" }],
    ["only invisible characters", { name: "\u200b\u200d\u2060" }],
    ["only an emoji variation selector", { name: "\ufe0f" }],
    ["only a blank letter", { name: "\u3164" }],
    ["only a blank symbol", { name: "\u2800" }],
    ["invisible and long", { name: "\u200b".repeat(500) }],
    ["missing", {}],
    ["null", { name: null }],
    ["a number", { name: 10 }],
  ])("rejects a name that is %s with a single message", (_case, body) => {
    const issues = createGroupRequestSchema.safeParse(body).error?.issues
    expect(issues?.map(({ path, message }) => ({ path, message }))).toEqual([
      { path: ["name"], message: "Dá um nome para o grupo." },
    ])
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
    expect(groupDetailSchema.safeParse(summary).success).toBe(false)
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
