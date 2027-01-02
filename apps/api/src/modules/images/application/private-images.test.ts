import { describe, expect, it } from "vitest"
import { InvalidImageError } from "../../../kernel/image-errors.js"
import { ownerOfImage } from "../domain/image-key.js"
import type { PrivateImageFiles } from "./ports/image-files.js"
import { PrivateImages } from "./private-images.js"

const OWNER = "0199a0a0-0000-7000-8000-000000000001"
const KEY = `${OWNER}.${"a".repeat(32)}.webp`
const CONTENT = new Uint8Array([1, 2])

function open(change: Partial<PrivateImageFiles> = {}) {
  const saved = new Map<string, Uint8Array>()
  const warnings: string[] = []
  const files: PrivateImageFiles = {
    write: async (key, content) => void saved.set(key, content),
    read: async (key) => saved.get(key) ?? null,
    remove: async (key) => void saved.delete(key),
    listSavedBefore: async () => [],
    ...change,
  }
  const processor = {
    process: async (content: Uint8Array) => {
      if (content.length === 0) throw new InvalidImageError()
      return content.map((byte) => byte * 2)
    },
  }
  const log = { warn: (message: string) => void warnings.push(message) }
  return { images: new PrivateImages(processor, files, log), saved, warnings }
}

const refusal = (key: string) =>
  Object.assign(new Error(`EACCES: '/private/${key}'`), { code: "EACCES" })

describe("PrivateImages (RN-242)", () => {
  it("saves the processed content under a new key, reads it and deletes it", async () => {
    const { images, saved } = open()

    const key = await images.save(OWNER, CONTENT)

    expect(await images.save(OWNER, CONTENT)).not.toBe(key)
    expect(await images.read(key)).toEqual(new Uint8Array([2, 4]))
    expect(await images.delete(key)).toBe(true)
    expect(await images.read(key)).toBeNull()
    expect(saved.size).toBe(1)
  })

  it("saves nothing when the content is not an image", async () => {
    const { images, saved } = open()

    await expect(images.save(OWNER, new Uint8Array())).rejects.toThrow(
      InvalidImageError
    )
    expect(saved.size).toBe(0)
  })

  it("leaves no part of a file that could not be written", async () => {
    const partial = new Set<string>()
    const { images } = open({
      write: async (key) => {
        partial.add(key)
        throw refusal(key)
      },
      remove: async (key) => void partial.delete(key),
    })

    await expect(images.save(OWNER, CONTENT)).rejects.toThrow("EACCES")
    expect(partial.size).toBe(0)
  })

  it("logs a failed delete without the key instead of failing", async () => {
    const { images, warnings } = open({
      remove: (key) => Promise.reject(refusal(key)),
    })

    expect(await images.delete(KEY)).toBe(false)

    expect(warnings).toEqual(["A private image was not deleted: EACCES"])
  })

  it("saves each image under its owner", async () => {
    const { images } = open()

    expect(ownerOfImage(await images.save(OWNER, CONTENT))).toBe(OWNER)
  })

  it.each(["", "../secret", `../${KEY}`, `${"a".repeat(32)}.webp`])(
    "touches no file with the key %j",
    async (key) => {
      const touched: string[] = []
      const { images } = open({
        read: async (name) => {
          touched.push(name)
          return CONTENT
        },
        remove: async (name) => void touched.push(name),
      })

      await expect(images.read(key)).resolves.toBeNull()
      await expect(images.delete(key)).resolves.toBe(false)
      expect(touched).toEqual([])
    }
  )
})
