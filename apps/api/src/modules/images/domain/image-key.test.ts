import { describe, expect, it } from "vitest"
import {
  isImageKey,
  newImageKey,
  newPrivateImageKey,
  ownerOfImage,
} from "./image-key.js"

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

describe("the key of a private image (RN-242)", () => {
  const owner = "0199a0a0-0000-7000-8000-000000000001"
  const id = "0123456789abcdef0123456789abcdef"

  it("says whose it is, and is never the key of a public one", () => {
    const key = newPrivateImageKey(owner)

    expect(ownerOfImage(key)).toBe(owner)
    expect(isImageKey(key)).toBe(false)
    expect(newPrivateImageKey(owner)).not.toBe(key)
  })

  it.each(["", "racha", `../${owner}`, `${owner}/`, owner.replace("a", "A")])(
    "is not made for %j",
    (ownerId) => {
      expect(() => newPrivateImageKey(ownerId)).toThrow()
    }
  )

  it.each([
    ...["", `${id}.webp`, `${owner}.webp`, `${owner}/${id}.webp`],
    ...[`${owner}${id}.webp`, `${owner}.${id}.webp\n`, `${owner}.${id}.png`],
    ...[`../${owner}.${id}.webp`, `${owner}.../${id}.webp`],
    `${owner.toUpperCase()}.${id}.webp`,
  ])("rejects %j", (key) => {
    expect(ownerOfImage(key)).toBeNull()
  })
})
