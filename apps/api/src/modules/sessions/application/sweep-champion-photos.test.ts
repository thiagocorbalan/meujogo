import { beforeEach, expect, it } from "vitest"
import { SweepChampionPhotos } from "./sweep-champion-photos.js"

const NOW = new Date("2027-01-02T12:00:00Z")

/** Two lost files, one in use, and each step in the log. */
class Folder {
  files = ["replaced", "used", "deleted"]
  owners: Record<string, string> = { deleted: "without photo" }
  /** The photo of each session of the database. */
  sessions = new Map<string, string | null>([
    ["with photo", "used"],
    ["without photo", null],
  ])
  /** What a change commits after the keys were listed. */
  committedLate?: string
  stuck: string[] = []
  log: string[] = []
  limit?: Date
  failsOn: "listKeysInUse" | "findKeyOf" | null = null

  async listSavedBefore(instant: Date) {
    this.limit = instant
    this.log.push("files")
    return this.files.map((key) => ({
      ...{ key, ownerId: this.owners[key] ?? "with photo" },
    }))
  }
  async listKeysInUse() {
    this.log.push("keys")
    if (this.failsOn === "listKeysInUse") throw new Error("no database")
    return [...this.sessions.values()].flatMap((key) => key ?? [])
  }
  async findKeyOf(sessionId: string) {
    if (this.failsOn === "findKeyOf") throw new Error("no database")
    return this.committedLate ?? this.sessions.get(sessionId)
  }
  async delete(key: string) {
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

it("deletes what a session no longer has", async () => {
  await expect(sweep()).resolves.toEqual({ deleted: 2, unknown: 0 })

  expect(folder.files).toEqual(["used"])
})

it("keeps and counts the files of a session that this database does not know", async () => {
  folder.sessions.delete("with photo")

  await expect(sweep()).resolves.toEqual({ deleted: 1, unknown: 2 })

  expect(folder.files).toEqual(["replaced", "used"])
})

it("leaves alone what was saved in the last hour", async () => {
  await sweep()

  expect(folder.limit).toEqual(new Date("2027-01-02T11:00:00Z"))
})

it("lists the files before the keys, so that a change in course is in both", async () => {
  await sweep()

  expect(folder.log).toEqual(["files", "keys"])
})

it("checks each file again before deleting it", async () => {
  folder.files = ["replaced"]
  folder.committedLate = "replaced"

  await expect(sweep()).resolves.toEqual({ deleted: 0, unknown: 0 })

  expect(folder.files).toEqual(["replaced"])
})

it.each(["listKeysInUse", "findKeyOf"] as const)(
  "deletes nothing when the database fails on %s",
  async (query) => {
    folder.failsOn = query

    await expect(sweep()).rejects.toThrow("no database")

    expect(folder.files).toHaveLength(3)
  }
)

it("goes on after a file that cannot be deleted, and does not count it", async () => {
  folder.stuck = ["replaced"]

  await expect(sweep()).resolves.toEqual({ deleted: 1, unknown: 0 })

  expect(folder.files).toEqual(["replaced", "used"])
})
