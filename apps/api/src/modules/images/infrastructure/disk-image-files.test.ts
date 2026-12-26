import { mkdtemp, readdir, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { DiskImageFiles } from "./disk-image-files.js"

const KEY = "0123456789abcdef0123456789abcdef.webp"
const content = new Uint8Array([1, 2, 3])

let root: string
let directory: string
let files: DiskImageFiles

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "images-"))
  directory = path.join(root, "not", "created")
  files = new DiskImageFiles(directory)
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe("DiskImageFiles", () => {
  it("creates the folder and reads back what it wrote", async () => {
    await files.write(KEY, content)

    expect(await readdir(directory)).toEqual([KEY])
    expect(new Uint8Array((await files.read(KEY)) ?? [])).toEqual(content)
  })

  it("never writes over a file", async () => {
    await files.write(KEY, content)

    await expect(files.write(KEY, new Uint8Array([9]))).rejects.toThrow()
    expect(new Uint8Array((await files.read(KEY)) ?? [])).toEqual(content)
  })

  it("reads null when there is no file", async () => {
    await expect(files.read(KEY)).resolves.toBeNull()
  })

  it("removes the file, and removing again is not an error", async () => {
    await files.write(KEY, content)

    await files.remove(KEY)
    await files.remove(KEY)

    expect(await readdir(directory)).toEqual([])
  })
})
