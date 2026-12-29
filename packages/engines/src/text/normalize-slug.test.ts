import { describe, expect, it } from "vitest"
import { normalizeSlug } from "./normalize-slug.ts"

describe("normalizeSlug (RN-015)", () => {
  it.each([
    ["Racha do Bolão às 3ª!", "racha-do-bolao-as-3"],
    ["Força Açaí", "forca-acai"],
    ["FUT DE QUINTA", "fut-de-quinta"],
    ["  Os   Primos  ", "os-primos"],
    ["...Pelada & Cia. (Sul)", "pelada-cia-sul"],
    ["Racha ⚽ do Zé", "racha-do-ze"],
    ["racha--2", "racha-2"],
    ["--racha--", "racha"],
    ["a\u0000b\n", "a-b"],
    ["Bola\u0303o", "bolao"],
    ["racha-2", "racha-2"],
  ])("turns %j into %j", (text, slug) => {
    expect(normalizeSlug(text)).toBe(slug)
  })

  it.each(["", "   ", "---", "⚽🔥", "サッカー"])(
    "is empty when %j has no letter or number",
    (text) => {
      expect(normalizeSlug(text)).toBe("")
    }
  )

  it("does not cut a long text", () => {
    expect(normalizeSlug("a".repeat(80))).toBe("a".repeat(80))
  })
})
