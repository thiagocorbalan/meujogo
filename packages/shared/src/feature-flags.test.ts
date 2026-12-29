import { describe, expect, it } from "vitest"
import {
  FEATURE_FLAG_KEYS,
  PLAN_LIMIT_KEYS,
  createFeatureFlagRequestSchema,
  featureFlagKeySchema,
  setFeatureFlagOverrideRequestSchema,
  updateFeatureFlagRequestSchema,
} from "./feature-flags.ts"

const issuesOf = (result: {
  error?: { issues: readonly { path: PropertyKey[]; message: string }[] }
}) => result.error?.issues.map(({ path, message }) => [path.join("."), message])

const create = (change: object) =>
  createFeatureFlagRequestSchema.safeParse({
    key: "teste_flag",
    description: "Só para testar",
    ...change,
  })

const KEY_INVALID =
  "A chave usa letras minúsculas sem acento, números e _, e começa por letra."

describe("createFeatureFlagRequestSchema (RN-202)", () => {
  it.each(["a", "sorteio2", "novo_sorteio", "sorteio_2", "a".repeat(60)])(
    "accepts the key %s",
    (key) => {
      expect(create({ key }).data?.key).toBe(key)
    }
  )

  it.each([
    undefined,
    null,
    1,
    ["teste_flag"],
    "",
    " teste_flag",
    "teste_flag\n",
    "teste\u0000flag",
    "Teste_flag",
    "TESTE",
    "testeFlag",
    "teste-flag",
    "teste flag",
    "teste/flag",
    "ação",
    "_teste",
    "teste_",
    "teste__flag",
    "2_teste",
    "teste\u200b",
  ])("refuses the key %j", (key) => {
    expect(issuesOf(create({ key }))).toEqual([["key", KEY_INVALID]])
  })

  it.each([61, 100_000])("refuses a key of %i characters", (length) => {
    expect(issuesOf(create({ key: "a".repeat(length) }))).toEqual([
      ["key", "A chave tem no máximo 60 caracteres."],
    ])
  })

  it.each(["show_ads", "history_months", "max_players", "max_groups_owned"])(
    "refuses %s, which is a limit of the plan (RN-203)",
    (key) => {
      expect(issuesOf(create({ key }))).toEqual([
        ["key", "Essa chave é de um limite do plano, não de uma flag."],
      ])
    }
  )

  it("cleans the description", () => {
    expect(create({ description: " Sorteio\u0000novo\n" }).data).toEqual({
      key: "teste_flag",
      description: "Sorteio novo",
    })
  })

  it.each([undefined, null, 1, "", " \n", "\u200b\u2800"])(
    "refuses the description %j",
    (description) => {
      expect(issuesOf(create({ description }))).toEqual([
        ["description", "Escreva para que serve a flag."],
      ])
    }
  )

  it("takes a description of up to 500 characters", () => {
    expect(create({ description: "🔥".repeat(500) }).success).toBe(true)
    expect(issuesOf(create({ description: "é".repeat(501) }))).toEqual([
      ["description", "A descrição tem no máximo 500 caracteres."],
    ])
  })

  it("does not let the flag be born on", () => {
    expect(create({ enabledByDefault: true }).data).toEqual({
      key: "teste_flag",
      description: "Só para testar",
    })
  })
})

describe("updateFeatureFlagRequestSchema (RN-202)", () => {
  it.each([true, false])("reads %j", (enabledByDefault) => {
    expect(updateFeatureFlagRequestSchema.parse({ enabledByDefault })).toEqual({
      enabledByDefault,
    })
  })

  it.each([undefined, null, "true", 1])("refuses %j", (enabledByDefault) => {
    expect(
      issuesOf(updateFeatureFlagRequestSchema.safeParse({ enabledByDefault }))
    ).toEqual([["enabledByDefault", "Diga se a flag fica ligada."]])
  })

  it.each(["outra_flag", "teste_flag", null])(
    "refuses to change the key to %j",
    (key) => {
      expect(
        issuesOf(
          updateFeatureFlagRequestSchema.safeParse({
            enabledByDefault: true,
            key,
          })
        )
      ).toEqual([["key", "A chave da flag não muda."]])
    }
  )
})

describe("setFeatureFlagOverrideRequestSchema", () => {
  it.each([undefined, null, "false", 0])("refuses %j", (enabled) => {
    expect(
      issuesOf(setFeatureFlagOverrideRequestSchema.safeParse({ enabled }))
    ).toEqual([["enabled", "Diga se a flag fica ligada."]])
  })
})

describe("the keys used by the code", () => {
  it("are valid, unique and never a limit of the plan (RN-203)", () => {
    const keys: readonly string[] = FEATURE_FLAG_KEYS

    expect(
      keys.filter((key) => !featureFlagKeySchema.safeParse(key).success)
    ).toEqual([])
    expect(new Set(keys).size).toBe(keys.length)
    expect(PLAN_LIMIT_KEYS.filter((key) => keys.includes(key))).toEqual([])
  })
})
