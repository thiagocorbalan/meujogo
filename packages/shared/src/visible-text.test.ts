import { describe, expect, it } from "vitest"
import {
  fromFirstVisible,
  limitedLine,
  nullableText,
  requiredText,
} from "./visible-text.ts"

const INVISIBLE_TEXTS = [
  "",
  "   ",
  "\u0000",
  "\u0007",
  "\u200b",
  "\u200b\u200d\u2060",
  "\ufe0f",
  "\u3164",
  "\u2800",
]

const CLEANED_TEXTS = [
  ["  Guga  ", "Guga"],
  ["a\u0000b", "a b"],
  ["a\r\n\tb", "a b"],
  ["\u0000Guga\u0085", "Guga"],
] as const

const KEPT_TEXTS = ["⚽", "👨‍👩‍👧‍👦", "❤️", "Zé  Roberto"]

describe("requiredText", () => {
  const schema = requiredText("Falta o texto.")

  it.each(CLEANED_TEXTS)("cleans %j", (text, clean) => {
    expect(schema.parse(text)).toBe(clean)
  })

  it.each(KEPT_TEXTS)("keeps %j as it is", (text) => {
    expect(schema.parse(text)).toBe(text)
  })

  it.each([...INVISIBLE_TEXTS, undefined, null, 10])(
    "rejects %j with the given message, once",
    (text) => {
      const issues = schema.safeParse(text).error?.issues
      expect(issues?.map(({ message }) => message)).toEqual(["Falta o texto."])
    }
  )
})

describe("nullableText", () => {
  const schema = nullableText("Não é texto.")

  it.each(CLEANED_TEXTS)("cleans %j", (text, clean) => {
    expect(schema.parse(text)).toBe(clean)
  })

  it.each([...INVISIBLE_TEXTS, null])("turns %j into null", (text) => {
    expect(schema.parse(text)).toBeNull()
  })

  it.each([undefined, 10])("rejects %j with the given message", (text) => {
    const issues = schema.safeParse(text).error?.issues
    expect(issues?.map(({ message }) => message)).toEqual(["Não é texto."])
  })
})

describe("limitedLine", () => {
  const schema = limitedLine(4, {
    invalid: "Não é texto.",
    tooLong: "Passou do máximo.",
  })

  it.each(CLEANED_TEXTS)("cleans %j", (text, clean) => {
    expect(schema.parse(text)).toBe(clean)
  })

  it.each([...INVISIBLE_TEXTS, "\u200b".repeat(5)])(
    "turns %j into an empty line",
    (text) => {
      expect(schema.parse(text)).toBe("")
    }
  )

  it.each([
    [null, "Não é texto."],
    ["🔥".repeat(5), "Passou do máximo."],
  ])("rejects %j", (text, message) => {
    const issues = schema.safeParse(text).error?.issues
    expect(issues?.map((issue) => issue.message)).toEqual([message])
  })
})

describe("fromFirstVisible", () => {
  it.each([
    ["Guga", "Guga"],
    ["  Guga Silva", "Guga Silva"],
    [`${"\u200b".repeat(60)}Guga`, "Guga"],
    ["\u0000\u2800\u200b Guga", "Guga"],
    ["Gu\u200bga", "Gu\u200bga"],
    ["🔥 Guga", "🔥 Guga"],
  ])("starts %j at the first character that shows", (text, expected) => {
    expect(fromFirstVisible(text)).toBe(expected)
  })

  it.each(["", "  ", "\u200b\u2800"])("has nothing left of %j", (text) => {
    expect(fromFirstVisible(text)).toBe("")
  })
})
