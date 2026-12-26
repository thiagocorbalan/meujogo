import { describe, expect, it } from "vitest"
import { isImageKey, newImageKey } from "./image-key.js"

describe("newImageKey (RN-240)", () => {
  it("has 128 random bits in a format it recognizes", () => {
    const key = newImageKey()

    expect(key).toMatch(/^[0-9a-f]{32}\.webp$/)
    expect(isImageKey(key)).toBe(true)
  })

  it("does not repeat", () => {
    const keys = Array.from({ length: 1000 }, newImageKey)
    expect(new Set(keys).size).toBe(1000)
  })
})

describe("isImageKey", () => {
  const id = "0123456789abcdef0123456789abcdef"

  it.each([
    "",
    id,
    `${id}.png`,
    `${id}.webp\n`,
    `${id}.webp\u0000`,
    `${id.toUpperCase()}.webp`,
    `${id}0.webp`,
    `../${id}.webp`,
    `x/${id}.webp`,
    "../../.env",
  ])("rejects %j", (value) => {
    expect(isImageKey(value)).toBe(false)
  })
})
