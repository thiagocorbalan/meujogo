import { describe, expect, it } from "vitest"
import { NotFoundError } from "../../../kernel/domain-error.js"
import { InvalidImageError } from "../../../kernel/image-errors.js"
import type { ImageFiles } from "./ports/image-files.js"
import type { ImageProcessor } from "./ports/image-processor.js"
import { ReadImage } from "./read-image.js"
import { StoredImages } from "./stored-images.js"

class InMemoryFiles implements ImageFiles {
  readonly saved = new Map<string, Uint8Array>()
  readonly reads: string[] = []

  async write(key: string, content: Uint8Array) {
    this.saved.set(key, content)
  }

  async read(key: string) {
    this.reads.push(key)
    return this.saved.get(key) ?? null
  }

  async remove(key: string) {
    this.saved.delete(key)
  }
}

const doubling: ImageProcessor = {
  process: async (content) => content.map((byte) => byte * 2),
}

const refusing: ImageProcessor = {
  process: async () => {
    throw new InvalidImageError()
  },
}

function storeWith(processor: ImageProcessor) {
  const files = new InMemoryFiles()
  const warnings: string[] = []
  const images = new StoredImages(
    processor,
    files,
    { warn: (message) => warnings.push(message) },
    "https://api.meujogo.app/x"
  )
  return { files, images, warnings }
}

describe("StoredImages", () => {
  it("saves the processed content under a new key each time", async () => {
    const { files, images } = storeWith(doubling)

    const first = await images.save(new Uint8Array([1, 2]))
    const second = await images.save(new Uint8Array([1, 2]))

    expect(first).not.toBe(second)
    expect(files.saved.get(first)).toEqual(new Uint8Array([2, 4]))
  })

  it("saves nothing when the content is not an image", async () => {
    const { files, images } = storeWith(refusing)

    await expect(images.save(new Uint8Array([1]))).rejects.toBeInstanceOf(
      InvalidImageError
    )
    expect(files.saved.size).toBe(0)
  })

  it("deletes the image", async () => {
    const { files, images } = storeWith(doubling)
    const key = await images.save(new Uint8Array([1]))

    await images.delete(key)

    expect(files.saved.size).toBe(0)
  })

  it("logs a failed delete instead of failing", async () => {
    const { files, images, warnings } = storeWith(doubling)
    files.remove = () => Promise.reject(new Error("EACCES"))

    await images.delete("abc.webp")

    expect(warnings).toEqual(["Image abc.webp was not deleted: EACCES"])
  })

  it("gives the absolute address, from the origin of the API", () => {
    const { images } = storeWith(doubling)

    expect(images.urlOf("abc.webp")).toBe(
      "https://api.meujogo.app/uploads/abc.webp"
    )
  })
})

describe("ReadImage", () => {
  it("reads what was saved", async () => {
    const { files, images } = storeWith(doubling)
    const key = await images.save(new Uint8Array([1]))

    await expect(new ReadImage(files).execute(key)).resolves.toEqual(
      new Uint8Array([2])
    )
  })

  it("answers not found to a key that does not exist", async () => {
    const { files } = storeWith(doubling)

    await expect(
      new ReadImage(files).execute("0123456789abcdef0123456789abcdef.webp")
    ).rejects.toBeInstanceOf(NotFoundError)
  })

  it("answers not found to another format without touching the files", async () => {
    const { files } = storeWith(doubling)

    await expect(
      new ReadImage(files).execute("../../.env")
    ).rejects.toBeInstanceOf(NotFoundError)
    expect(files.reads).toEqual([])
  })
})
