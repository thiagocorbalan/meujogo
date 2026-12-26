import { describe, expect, it } from "vitest"
import { nullableText, requiredText, visibleTexts } from "./visible-text.ts"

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

describe("visibleTexts", () => {
  it("cleans each text, keeps the order and drops the invisible ones", () => {
    expect(
      visibleTexts([" Guga ", ...INVISIBLE_TEXTS, "Lu\u0000cão", "Guga"])
    ).toEqual(["Guga", "Lu cão", "Guga"])
  })
})
