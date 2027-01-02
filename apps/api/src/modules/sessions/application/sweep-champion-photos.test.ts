import { beforeEach, expect, it } from "vitest"
import { SweepChampionPhotos } from "./sweep-champion-photos.js"

const NOW = new Date("2027-01-02T12:00:00Z")

/** Two lost files, one in use, and each step in the log. */
class Folder {
  files = ["lost-1", "used", "lost-2"]
  inUse = ["used"]
  /** What a change commits after the keys were listed. */
  committedLate: string[] = []
  stuck: string[] = []
  log: string[] = []
  limit?: Date
  failsOn: "listKeysInUse" | "isInUse" | null = null

  async listSavedBefore(instant: Date) {
    this.limit = instant
    this.log.push("files")
    return [...this.files]
  }
  async listKeysInUse() {
    this.log.push("keys")
    if (this.failsOn === "listKeysInUse") throw new Error("no database")
    return [...this.inUse]
  }
  async isInUse(key: string) {
    if (this.failsOn === "isInUse") throw new Error("no database")
    return [...this.inUse, ...this.committedLate].includes(key)
  }
  async delete(key: string) {
    this.log.push(`delete ${key}`)
    if (this.stuck.includes(key)) return false
    this.files = this.files.filter((file) => file !== key)
    return true
  }
}

let folder: Folder

beforeEach(() => {
  folder = new Folder()
})

const sweep = () => new SweepChampionPhotos(folder, folder, () => NOW).execute()

it("deletes only the files that no session has", async () => {
  await expect(sweep()).resolves.toBe(2)

  expect(folder.files).toEqual(["used"])
})

it("leaves alone what was saved in the last hour", async () => {
  await sweep()

  expect(folder.limit).toEqual(new Date("2027-01-02T11:00:00Z"))
})

it("lists the files before the keys, so that a change in course is in both", async () => {
  await sweep()

  expect(folder.log.slice(0, 2)).toEqual(["files", "keys"])
})

it("checks each file again before deleting it", async () => {
  folder.committedLate = ["lost-1"]

  await expect(sweep()).resolves.toBe(1)

  expect(folder.files).toEqual(["lost-1", "used"])
})

it.each(["listKeysInUse", "isInUse"] as const)(
  "deletes nothing when the database fails on %s",
  async (query) => {
    folder.failsOn = query

    await expect(sweep()).rejects.toThrow("no database")

    expect(folder.files).toHaveLength(3)
  }
)

it("goes on after a file that cannot be deleted, and does not count it", async () => {
  folder.stuck = ["lost-1"]

  await expect(sweep()).resolves.toBe(1)

  expect(folder.files).toEqual(["lost-1", "used"])
})
