import { describe, expect, it } from "vitest"
import { firstFreeSlug, slugify } from "./slug.js"

describe("slugify (RN-015)", () => {
  it.each([
    ["Racha do Bolão às 3ª!", "racha-do-bolao-as-3"],
    ["Força Açaí", "forca-acai"],
    ["FUT DE QUINTA", "fut-de-quinta"],
    ["  Os   Primos  ", "os-primos"],
    ["...Pelada & Cia. (Sul)", "pelada-cia-sul"],
    ["Racha ⚽ do Zé", "racha-do-ze"],
  ])("turns %j into %j", (name, slug) => {
    expect(slugify(name)).toBe(slug)
  })

  it.each(["⚽🔥", "!!!", "サッカー"])(
    "falls back to grupo when %j has no letter or number",
    (name) => {
      expect(slugify(name)).toBe("grupo")
    }
  )

  it("cuts a long name at 50 characters", () => {
    expect(slugify("a".repeat(80))).toBe("a".repeat(50))
  })

  it("leaves no hyphen at the end of the cut", () => {
    expect(slugify(`${"a".repeat(49)} racha`)).toBe("a".repeat(49))
  })
})

describe("firstFreeSlug (RN-015)", () => {
  it.each([
    ["nothing taken", [], "racha"],
    ["the base taken", ["racha"], "racha-2"],
    ["the base and the 2 taken", ["racha", "racha-2"], "racha-3"],
    ["a gap in the middle", ["racha", "racha-3"], "racha-2"],
    ["only a suffixed one taken", ["racha-2"], "racha"],
    ["a similar slug", ["racha", "racha-do-ze"], "racha-2"],
  ])("with %s", (_case, taken, slug) => {
    expect(firstFreeSlug("racha", new Set(taken))).toBe(slug)
  })
})
