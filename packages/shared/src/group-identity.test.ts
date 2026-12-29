import { describe, expect, it } from "vitest"
import {
  groupEmblemSchema,
  lowContrastErrorSchema,
  updateGroupIdentityRequestSchema,
} from "./group-identity.ts"

const SLUG_INVALID =
  "Use só letras minúsculas sem acento, números e um hífen entre as palavras."
const SLUG_TOO_LONG = "O endereço do grupo tem no máximo 60 caracteres."
const CHANGE_REQUIRED = "Mude pelo menos um campo."

function errorsOf(body: unknown) {
  const { error } = updateGroupIdentityRequestSchema.safeParse(body)
  return error?.issues.map(({ path, message }) => [path.join("."), message])
}

describe("updateGroupIdentityRequestSchema (RN-015)", () => {
  it.each([
    { name: "Racha" },
    { slug: "racha-2" },
    { accentColor: "#2F6FD6" },
    { accentColor: null },
    { name: "Racha", slug: "racha", accentColor: null },
    { name: "Racha", slug: "racha", accentColor: "#2F6FD6" },
  ])("accepts %j", (body) => {
    expect(updateGroupIdentityRequestSchema.parse(body)).toEqual(body)
  })

  it.each([{}, { role: "owner" }, { name: undefined }, { accentColor: undefined }])(
    "refuses %j, which changes nothing",
    (body) => {
      expect(errorsOf(body)).toEqual([["", CHANGE_REQUIRED]])
    }
  )

  it.each([null, [], "racha", undefined])("refuses the body %j", (body) => {
    expect(updateGroupIdentityRequestSchema.safeParse(body).success).toBe(false)
  })

  it("drops fields outside the contract", () => {
    expect(
      updateGroupIdentityRequestSchema.parse({ name: "Racha", plan: "free" })
    ).toEqual({ name: "Racha" })
  })

  it.each(["a".repeat(40), "🔥".repeat(40)])(
    "accepts the name %s, of 40 characters",
    (name) => {
      expect(updateGroupIdentityRequestSchema.parse({ name })).toEqual({ name })
    }
  )

  it.each(["a".repeat(41), "🔥".repeat(41)])(
    "refuses the name %s, of 41 characters, in the field",
    (name) => {
      expect(errorsOf({ name })).toEqual([
        ["name", "O nome do grupo tem no máximo 40 caracteres."],
      ])
    }
  )

  it.each(["", "  ", "\u200b", null, 10])("refuses the name %j", (name) => {
    expect(errorsOf({ name })).toEqual([["name", "Dá um nome para o grupo."]])
  })

  it("cleans the name as the creation does", () => {
    expect(
      updateGroupIdentityRequestSchema.parse({ name: " a\u0000b " })
    ).toEqual({ name: "a b" })
  })

  it.each(["a", "3", "racha-do-bolao", "a".repeat(60)])(
    "accepts the slug %s",
    (slug) => {
      expect(updateGroupIdentityRequestSchema.parse({ slug })).toEqual({ slug })
    }
  )

  it.each([
    "",
    " racha",
    "Racha",
    "bolão",
    "racha--2",
    "-racha",
    "racha-",
    "racha do ze",
    "racha_2",
    "a/b",
    "a\u0000b",
    "racha\n",
    null,
    10,
  ])("refuses the slug %j", (slug) => {
    expect(errorsOf({ slug })).toEqual([["slug", SLUG_INVALID]])
  })

  it.each(["a".repeat(61), "ã-".repeat(100_000)])(
    "refuses a slug over 60 characters with a single error",
    (slug) => {
      expect(errorsOf({ slug })).toEqual([["slug", SLUG_TOO_LONG]])
    }
  )

  it.each(["#2f6fd6", "#2F6fD6"])("turns the color %s into capitals", (hex) => {
    expect(
      updateGroupIdentityRequestSchema.parse({ accentColor: hex })
    ).toEqual({ accentColor: "#2F6FD6" })
  })

  it.each(["", "#FFF", "2F6FD6", "#2F6FDG", "#2F6FD6\n", "red", "null", 10])(
    "refuses the color %j",
    (accentColor) => {
      expect(errorsOf({ accentColor })).toEqual([
        ["accentColor", "Escolha uma cor válida."],
      ])
    }
  )
})

describe("groupEmblemSchema", () => {
  it("carries the address of the emblem", () => {
    const emblem = { emblemUrl: "https://api.meujogo.app/uploads/a.webp" }
    expect(groupEmblemSchema.parse(emblem)).toEqual(emblem)
    expect(groupEmblemSchema.safeParse({ emblemUrl: null }).success).toBe(false)
  })
})

describe("lowContrastErrorSchema", () => {
  const error = {
    code: "low_contrast",
    message: "Essa cor some no fundo claro. Que tal esta?",
    details: {
      fields: { accentColor: ["Essa cor some no fundo claro. Que tal esta?"] },
      background: "light",
      suggestedColor: "#8D8D8D",
    },
  }

  it("carries the background and the suggested color", () => {
    expect(lowContrastErrorSchema.parse(error)).toEqual(error)
  })

  it.each([
    ["another code", { code: "slug_taken" }],
    ["no details", { details: undefined }],
    ["no suggestion", { details: { ...error.details, suggestedColor: null } }],
    ["another background", { details: { ...error.details, background: "x" } }],
  ])("refuses %s", (_case, change) => {
    expect(
      lowContrastErrorSchema.safeParse({ ...error, ...change }).success
    ).toBe(false)
  })
})
