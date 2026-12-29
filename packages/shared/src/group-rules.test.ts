import { describe, expect, it } from "vitest"
import {
  MAX_GROUP_RULES,
  countGroupRulesCharacters,
  groupRulesSchema,
  markGroupRulesSeenRequestSchema,
  saveGroupRulesRequestSchema,
} from "./group-rules.ts"

const REQUIRED = "Escreva as regras do grupo."
const TOO_LONG = "Passou do limite de 20 mil caracteres."

function save(contentMd: unknown) {
  return saveGroupRulesRequestSchema.parse({ contentMd }).contentMd
}

function issuesOf(contentMd: unknown) {
  return saveGroupRulesRequestSchema
    .safeParse({ contentMd })
    .error?.issues.map(({ path, message }) => [path.join("."), message])
}

describe("saveGroupRulesRequestSchema (RN-016)", () => {
  it.each([
    "# Regras\n\n- Chegar no horário\n- Pagar até sexta\n",
    "    código com recuo\n\ttabulação  \n",
    '<script>alert(1)</script> <img src=x onerror="alert(1)">',
    "👨‍👩‍👧‍👦 ❤️ مرحبا",
  ])("keeps %j as it was written", (text) => {
    expect(save(text)).toBe(text)
  })

  it.each([
    ["a\r\nb\rc\nd", "a\nb\nc\nd"],
    ["a\r\n\r\nb", "a\n\nb"],
    ["a\u0000b\u0007c\u001b\u007f\u0085", "abc"],
    ["a\ud83db", "a\ufffdb"],
    ["\udd25a", "\ufffda"],
  ])("cleans %j", (text, clean) => {
    expect(save(text)).toBe(clean)
    expect(save(clean)).toBe(clean)
  })

  it.each([
    ["letters", "a".repeat(20_000)],
    ["emoji", "🔥".repeat(20_000)],
    ["line breaks of two characters", `a${"\r\n".repeat(19_999)}`],
    ["control characters, which do not count", `${"a".repeat(20_000)}\u0000`],
  ])("accepts 20,000 %s", (_name, text) => {
    expect(issuesOf(text)).toBeUndefined()
  })

  it.each([
    ["letters", "a".repeat(20_001)],
    ["emoji", "🔥".repeat(20_001)],
    ["line breaks", `a${"\r\n".repeat(20_000)}`],
    ["invisible characters", `a${"\u200b".repeat(20_000)}`],
  ])("rejects 20,001 %s", (_name, text) => {
    expect(issuesOf(text)).toEqual([["contentMd", TOO_LONG]])
  })

  it.each([
    ["nothing", ""],
    ["white space", " \n\t\r\n "],
    ["control characters", "\u0000"],
    ["invisible characters", "\u200b\u2060"],
    ["blank Braille", "\u2800"],
    ["invisible characters past the limit", "\u200b".repeat(20_001)],
  ])("turns %s into an empty text, which clears the rules", (_name, text) => {
    expect(save(text)).toBe("")
  })

  it.each([undefined, null, 10, ["a"]])("rejects %j, once", (contentMd) => {
    expect(issuesOf(contentMd)).toEqual([["contentMd", REQUIRED]])
  })
})

describe("countGroupRulesCharacters", () => {
  it.each([
    ["", 0],
    ["olá", 3],
    ["🔥🔥", 2],
    ["a\r\nb", 3],
    ["a\u0000b", 2],
    ["\ud83d", 1],
    ["  \n", 3],
  ])("counts %j as %i", (text, count) => {
    expect(countGroupRulesCharacters(text)).toBe(count)
  })

  it("uses the limit of the spec", () => {
    expect(MAX_GROUP_RULES).toBe(20_000)
  })
})

describe("markGroupRulesSeenRequestSchema", () => {
  it.each([1, 2_147_483_647])("accepts version %i", (version) => {
    expect(markGroupRulesSeenRequestSchema.parse({ version })).toEqual({
      version,
    })
  })

  it.each([
    0,
    -1,
    1.5,
    2_147_483_648,
    1e300,
    Number.NaN,
    Infinity,
    "1",
    null,
    undefined,
  ])("rejects version %s, once", (version) => {
    const issues = markGroupRulesSeenRequestSchema.safeParse({ version }).error
      ?.issues
    expect(issues?.map(({ path, message }) => [path, message])).toEqual([
      [["version"], "Versão inválida."],
    ])
  })
})

describe("groupRulesSchema", () => {
  const rules = {
    contentMd: "# Regras",
    version: 3,
    updatedAt: "2026-12-27T12:00:00.000Z",
  }

  it.each([
    { rules, hasUnseenVersion: true },
    { rules: null, hasUnseenVersion: false },
  ])("accepts %j", (response) => {
    expect(groupRulesSchema.parse(response)).toEqual(response)
  })

  it("does not carry who edited", () => {
    const response = {
      rules: { ...rules, updatedBy: "u" },
      hasUnseenVersion: false,
    }
    expect(groupRulesSchema.parse(response).rules).toEqual(rules)
  })
})
