import { describe, expect, it } from "vitest"
import {
  GROUP_SETTINGS_RANGES,
  editableGroupSettingsSchema,
  groupSettingsSchema,
  updateGroupSettingsRequestSchema,
} from "./group-settings.ts"

const VENUE_ID = "7b9d4e2a-5c1f-4a8b-8e3d-6f0a1b2c3d4e"

const valid = {
  fieldPlayersPerTeam: 4,
  maxTeams: 3,
  sessionDurationMin: 60,
  matchDurationMin: 10,
  changeoverEnabled: false,
  changeoverMin: 2,
  goalkeeperMode: "fixed",
  rotationMode: "two_in_a_row",
  leftoverPolicy: "rotate_loser",
  assistsEnabled: true,
  drawMode: "balanced",
  eloKFactor: 32,
  requiresApproval: false,
  defaultVenueId: VENUE_ID,
}

const RANGES = [
  ["fieldPlayersPerTeam", 3, 11],
  ["maxTeams", 2, 6],
  ["sessionDurationMin", 20, 300],
  ["matchDurationMin", 3, 60],
  ["changeoverMin", 0, 10],
  ["eloKFactor", 8, 64],
] as const

function issuesOf(value: unknown) {
  return editableGroupSettingsSchema
    .safeParse(value)
    .error?.issues.map(({ path, message }) => ({ path, message }))
}

function without(field: string) {
  return Object.fromEntries(
    Object.entries(valid).filter(([name]) => name !== field)
  )
}

describe("editableGroupSettingsSchema (RN-010, RN-011)", () => {
  it("accepts every parameter as it comes", () => {
    expect(editableGroupSettingsSchema.parse(valid)).toEqual(valid)
  })

  describe.each(RANGES)("%s from %i to %i", (field, min, max) => {
    const message = `Use um número inteiro, entre ${String(min)} e ${String(max)}.`

    it("has the range that the screen shows", () => {
      expect(GROUP_SETTINGS_RANGES[field]).toEqual({ min, max })
    })

    it.each([min, max])("accepts the limit %i", (value) => {
      const request = { ...valid, [field]: value }
      expect(editableGroupSettingsSchema.parse(request)).toEqual(request)
    })

    it.each([
      min - 1,
      max + 1,
      min + 0.5,
      1e20,
      -1e20,
      Infinity,
      NaN,
      String(min),
      "",
      " ",
      null,
      undefined,
      true,
      false,
      [min],
      {},
    ])("rejects %j with a single message", (value) => {
      expect(issuesOf({ ...valid, [field]: value })).toEqual([
        { path: [field], message },
      ])
    })
  })

  it("checks the changeover time even when it is off", () => {
    expect(
      issuesOf({ ...valid, changeoverEnabled: false, changeoverMin: 11 })
    ).toEqual([{ path: ["changeoverMin"], message: "Use um número inteiro, entre 0 e 10." }])
  })

  it.each([
    ["goalkeeperMode", ["fixed", "per_team", "none"]],
    ["rotationMode", ["two_in_a_row", "winner_stays"]],
    ["leftoverPolicy", ["rotate_loser", "substitution_only", "distribute"]],
    ["drawMode", ["random", "balanced"]],
  ])("accepts in %s only %j", (field, options) => {
    for (const option of options) {
      const request = { ...valid, [field]: option }
      expect(editableGroupSettingsSchema.parse(request)).toEqual(request)
    }
    for (const value of ["other", "FIXED", "", null, undefined, 0, options]) {
      expect(issuesOf({ ...valid, [field]: value })).toEqual([
        { path: [field], message: "Escolha uma das opções." },
      ])
    }
  })

  it.each(["changeoverEnabled", "assistsEnabled", "requiresApproval"])(
    "accepts in %s only true and false",
    (field) => {
      for (const value of [true, false]) {
        const request = { ...valid, [field]: value }
        expect(editableGroupSettingsSchema.parse(request)).toEqual(request)
      }
      for (const value of ["true", "", 0, 1, null, undefined]) {
        expect(issuesOf({ ...valid, [field]: value })).toEqual([
          { path: [field], message: "Escolha ligado ou desligado." },
        ])
      }
    }
  )

  it("accepts no default venue, but not a malformed or missing one", () => {
    const request = { ...valid, defaultVenueId: null }
    expect(editableGroupSettingsSchema.parse(request)).toEqual(request)

    for (const defaultVenueId of ["", "1", `${VENUE_ID}\u0000`, 1, undefined]) {
      expect(issuesOf({ ...valid, defaultVenueId })).toEqual([
        {
          path: ["defaultVenueId"],
          message: "Escolha uma das quadras ativas do grupo.",
        },
      ])
    }
  })

  it.each(Object.keys(valid))("asks for %s", (field) => {
    expect(issuesOf(without(field))?.map(({ path }) => path)).toEqual([[field]])
  })

  it("tells every wrong field at once", () => {
    expect(issuesOf({})?.map(({ path }) => path[0])).toEqual(Object.keys(valid))
  })

  it("drops what the admin does not set", () => {
    expect(
      editableGroupSettingsSchema.parse({
        ...valid,
        initialElo: 9999,
        groupId: "other",
      })
    ).toEqual(valid)
  })

  it.each([undefined, null, [], "x", 1])("rejects the body %j", (body) => {
    expect(editableGroupSettingsSchema.safeParse(body).success).toBe(false)
  })
})

describe("updateGroupSettingsRequestSchema (RN-010, RN-011)", () => {
  const parse = (body: unknown) =>
    updateGroupSettingsRequestSchema.safeParse(body)

  it.each(Object.entries(valid))("accepts %s alone", (field, value) => {
    expect(parse({ [field]: value }).data).toEqual({ [field]: value })
  })

  it("accepts every field together", () => {
    expect(parse(valid).data).toEqual(valid)
  })

  it.each(Object.keys(valid))(
    "refuses a wrong %s with the words of the whole form",
    (field) => {
      for (const value of [null, "other", 1e20]) {
        // No default venue is a choice.
        if (field === "defaultVenueId" && value === null) continue
        const { error } = parse({ [field]: value })
        expect(
          error?.issues.map(({ path, message }) => ({ path, message }))
        ).toEqual(issuesOf({ ...valid, [field]: value }))
      }
    }
  )

  it.each([{}, { initialElo: 1500 }, { other: 1 }, { maxTeams: undefined }])(
    "asks for at least one change: %j",
    (body) => {
      expect(parse(body).error?.issues).toEqual([
        expect.objectContaining({
          path: [],
          message: "Mude pelo menos um campo.",
        }),
      ])
    }
  )

  it("drops what the admin does not set", () => {
    expect(parse({ eloKFactor: 40, initialElo: 9999, other: 1 }).data).toEqual({
      eloKFactor: 40,
    })
  })

  it.each([undefined, null, [], "x", 1])("rejects the body %j", (body) => {
    expect(parse(body).success).toBe(false)
  })
})

describe("groupSettingsSchema", () => {
  it("brings the initial ELO, and nothing beyond the parameters", () => {
    const settings = { ...valid, initialElo: 1200 }

    expect(groupSettingsSchema.parse({ ...settings, groupId: "x" })).toEqual(
      settings
    )
    expect(groupSettingsSchema.safeParse(valid).success).toBe(false)
  })
})
