import { describe, expect, it } from "vitest"
import { createGroupRequestSchema } from "./create-group.ts"
import { DEFAULT_VEST_SET } from "./venues.ts"

function errorsOf(body: unknown) {
  return createGroupRequestSchema
    .safeParse(body)
    .error?.issues.map(({ path, message }) => [path.join("."), message])
}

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

describe("createGroupRequestSchema answers (UC-01)", () => {
  const answers = {
    name: "Racha",
    goalkeeperMode: "per_team",
    fieldPlayersPerTeam: 5,
    rotationMode: "winner_stays",
    venue: {
      name: "Arena",
      address: "Rua A, 10",
      mapsUrl: "https://maps.app.goo.gl/x",
      vestSet: [...DEFAULT_VEST_SET],
    },
    requestId: "3f0c2b1e-8a4d-4c6f-9b7e-1d2a3c4b5e6f",
  }

  it("accepts every answer", () => {
    expect(createGroupRequestSchema.parse(answers)).toEqual(answers)
  })

  it("leaves out what was not answered, without filling a default", () => {
    expect(createGroupRequestSchema.parse({ name: "Racha" })).toEqual({
      name: "Racha",
    })
  })

  it("drops what the person does not choose", () => {
    const extra = { ownerId: "user_2", plan: "pro", maxTeams: 6, slug: "x" }
    expect(createGroupRequestSchema.parse({ ...answers, ...extra })).toEqual(
      answers
    )
  })

  it.each([3, 11])("accepts %i outfield players (RN-010)", (value) => {
    expect(errorsOf({ name: "Racha", fieldPlayersPerTeam: value })).toBe(
      undefined
    )
  })

  it.each([
    ["fieldPlayersPerTeam", [0, 2, 12, 4.5, "4", null, 1e21], "Use um número inteiro, entre 3 e 11."],
    ["goalkeeperMode", ["", "FIXED", null, 1], "Escolha uma das opções."],
    ["rotationMode", ["", "other", null, 1], "Escolha uma das opções."],
    ["venue", [null, "Arena", [], 1], "Confira os dados da quadra."],
    [
      "requestId",
      ["", "1", null, 1, "3f0c2b1e-8a4d-4c6f-9b7e"],
      "Não deu para criar o grupo. Comece de novo.",
    ],
  ])("refuses an invalid %s in its field (RN-011)", (field, values, text) => {
    for (const value of values) {
      expect(errorsOf({ name: "Racha", [field]: value })).toEqual([
        [field, text],
      ])
    }
  })

  it("validates the venue as the venue form does", () => {
    const venue = {
      name: "a".repeat(201),
      address: "a".repeat(501),
      mapsUrl: "javascript:alert(1)",
      vestSet: [{ name: "Azul", hex: "blue", isDefault: true }],
    }

    expect(errorsOf({ name: "Racha", venue })).toEqual([
      ["venue.name", "O nome vai até 200 caracteres."],
      ["venue.address", "O endereço vai até 500 caracteres."],
      ["venue.mapsUrl", "Cole um link que comece com http:// ou https://."],
      ["venue.vestSet.0.hex", "Escolha uma cor válida."],
    ])
  })

  it("asks for the name and the vests of a venue that is given", () => {
    expect(errorsOf({ name: "Racha", venue: {} })).toEqual([
      ["venue.name", "Dá um nome para a quadra."],
      ["venue.vestSet", "Escolha as cores dos coletes."],
    ])
  })
})
