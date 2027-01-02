import {
  chmod,
  mkdir,
  mkdtemp,
  rm,
  stat,
  symlink,
  utimes,
  writeFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { PrivateDiskImageFiles } from "./private-disk-image-files.js"

const OWNER = "0199a0a0-0000-7000-8000-000000000001"
const keyOf = (digit: string) => `${OWNER}.${digit.repeat(32)}.webp`
const OLD = keyOf("a")
const NEW = keyOf("b")
const LINK = keyOf("c")
const FOLDER = keyOf("d")
const CONTENT = new Uint8Array([1])
const PUBLIC = `${"a".repeat(32)}.webp`
const NOON = new Date("2027-01-02T12:00:00Z")

let root: string
let directory: string
let files: PrivateDiskImageFiles

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "private-images-"))
  directory = path.join(root, "uploads", "private")
  files = new PrivateDiskImageFiles(directory)
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

const modeOf = async (file: string) => (await stat(file)).mode & 0o777

const savedAt = (file: string, time: string) => {
  const date = new Date(`2027-01-02T${time}Z`)
  return utimes(file, date, date)
}

describe("PrivateDiskImageFiles", () => {
  it("only lets its own account in, and leaves the public folder as it is", async () => {
    await files.write(OLD, CONTENT)

    expect(await modeOf(directory)).toBe(0o700)
    expect(await modeOf(path.join(directory, OLD))).toBe(0o600)
    expect(await modeOf(path.dirname(directory))).not.toBe(0o700)
  })

  it("closes a folder that was already there and open", async () => {
    await mkdir(directory, { recursive: true })
    await chmod(directory, 0o755)

    await files.write(OLD, CONTENT)

    expect(await modeOf(directory)).toBe(0o700)
  })

  it("lists the images from before the instant, and nothing that is not one", async () => {
    await files.write(OLD, CONTENT)
    await files.write(NEW, CONTENT)
    await savedAt(path.join(directory, OLD), "11:59:59")
    await savedAt(path.join(directory, NEW), "12:00:00")
    for (const name of ["notes.txt", PUBLIC, `${OLD}.bak`]) {
      await writeFile(path.join(directory, name), "")
      await savedAt(path.join(directory, name), "01:00:00")
    }
    await symlink(path.join(directory, OLD), path.join(directory, LINK))
    await mkdir(path.join(directory, FOLDER))
    await savedAt(path.join(directory, FOLDER), "01:00:00")
    const publicImage = path.join(path.dirname(directory), OLD)
    await writeFile(publicImage, "")
    await savedAt(publicImage, "01:00:00")

    await expect(files.listSavedBefore(NOON)).resolves.toEqual([
      { key: OLD, ownerId: OWNER },
    ])
  })

  it("lists nothing before the first image", async () => {
    await expect(files.listSavedBefore(NOON)).resolves.toEqual([])
  })
})
