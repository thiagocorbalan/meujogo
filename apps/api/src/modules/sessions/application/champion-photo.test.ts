import { beforeEach, describe, expect, it } from "vitest"
import { NotFoundError } from "../../../kernel/domain-error.js"
import { SessionNotClosedError } from "../domain/session-errors.js"
import type { Session } from "../domain/session.js"
import { ChangeChampionPhoto } from "./change-champion-photo.js"
import { DeleteChampionPhoto } from "./delete-champion-photo.js"
import { ReadChampionPhoto } from "./read-champion-photo.js"
import { ReplaceChampionPhoto } from "./replace-champion-photo.js"
import type { SessionRef } from "./session-ref.js"

const REF = { groupId: "racha", sessionId: "tonight" }
const PHOTO = new Uint8Array([1])

/** The session, its photo and the files, with each step that matters in the log. */
class World {
  status: Session["status"] | null = "closed"
  /** Of the session, when the lock answers something else than the first reading. */
  lockedStatus?: Session["status"] | null
  key: string | null = null
  readonly files = new Map<string, Uint8Array>()
  log: string[] = []
  /** `lost` commits and then loses the connection. */
  commit: "works" | "fails" | "lost" | "fails for good" = "works"
  private queue: Promise<unknown> = Promise.resolve()
  private nextFile = 0

  /** One at a time, as the lock of the session does. */
  async run<Result>(work: () => Promise<Result>): Promise<Result> {
    const result = this.queue.then(async () => {
      const before = this.key
      const answer = await work()
      if (this.commit !== "works") {
        if (this.commit !== "lost") this.key = before
        if (this.commit !== "fails for good") this.commit = "works"
        throw new Error("commit failed")
      }
      this.log.push("commit")
      return answer
    })
    this.queue = result.catch(() => undefined)
    return result
  }
  async find({ groupId }: SessionRef) {
    return this.sessionIn(groupId, this.status)
  }
  async lock({ groupId }: SessionRef) {
    const { status, lockedStatus = status } = this
    return this.sessionIn(groupId, lockedStatus)
  }
  async findPhotoKey({ groupId }: SessionRef) {
    return groupId === REF.groupId ? this.key : null
  }
  async savePhotoKey(_ref: SessionRef, key: string | null) {
    this.key = key
  }
  async save(content: Uint8Array) {
    const key = `photo-${String(++this.nextFile)}`
    this.files.set(key, content)
    this.log.push(`save ${key}`)
    return key
  }
  async listSavedBefore() {
    return []
  }
  async read(key: string) {
    return this.files.get(key) ?? null
  }
  async delete(key: string) {
    this.log.push(`delete ${key}`)
    return this.files.delete(key)
  }
  publish(change: unknown) {
    this.log.push(`publish ${JSON.stringify(change)}`)
  }

  private sessionIn(groupId: string, status: Session["status"] | null) {
    const isThere = groupId === REF.groupId && status !== null
    return isThere ? ({ id: REF.sessionId, status } as Session) : null
  }
}

const PUBLISHED = `publish ${JSON.stringify({ ...REF, changes: ["session"] })}`

let world: World

beforeEach(() => {
  world = new World()
})

const replacing = () => new ReplaceChampionPhoto(world, world, world, world)
const change = (ref = REF) =>
  new ChangeChampionPhoto(world, world, replacing(), world).execute({
    ...{ ...ref, content: PHOTO },
  })
const remove = (ref = REF) =>
  new DeleteChampionPhoto(world, replacing(), world).execute(ref)
const read = (ref = REF) => new ReadChampionPhoto(world, world).execute(ref)

describe("ChangeChampionPhoto (RN-242)", () => {
  it("saves the first photo and publishes the session", async () => {
    await expect(change()).resolves.toBe("photo-1")

    expect(world.key).toBe("photo-1")
    expect(world.log).toEqual(["save photo-1", "commit", PUBLISHED])
  })

  it("deletes the old file only once the new one is committed", async () => {
    await change()
    world.log = []

    await change()

    expect(world.log).toEqual([
      ...["save photo-2", "commit", PUBLISHED, "delete photo-1"],
    ])
    expect([...world.files.keys()]).toEqual(["photo-2"])
  })

  it("deletes the new file and keeps the old one when the change fails", async () => {
    await change()
    world.log = []
    world.commit = "fails"

    await expect(change()).rejects.toThrow("commit failed")

    expect(world.log).toEqual(["save photo-2", "commit", "delete photo-2"])
    expect([...world.files.keys()]).toEqual([world.key])
  })

  it("keeps the new file when only the answer of the commit was lost", async () => {
    world.commit = "lost"

    await expect(change()).rejects.toThrow("commit failed")

    expect(world.key).toBe("photo-1")
    expect([...world.files.keys()]).toEqual(["photo-1"])
  })

  it("leaves the new file to the sweep when it cannot tell what happened", async () => {
    world.commit = "fails for good"

    await expect(change()).rejects.toThrow("commit failed")

    expect(world.log).toEqual(["save photo-1"])
  })

  it("leaves one file after two changes at the same time", async () => {
    await change()

    await Promise.all([change(), change()])

    expect([...world.files.keys()]).toEqual([world.key])
  })

  it.each(["in_progress", "canceled", "voided"] as const)(
    "refuses a session that is %s before touching the image",
    async (status) => {
      world.status = status

      await expect(change()).rejects.toThrow(SessionNotClosedError)
      expect(world.log).toEqual([])
    }
  )

  it("refuses with the lock a session that is no longer closed, without leaving the file", async () => {
    world.lockedStatus = "voided"

    await expect(change()).rejects.toThrow(SessionNotClosedError)
    expect(world.files.size).toBe(0)
    expect(world.log).not.toContain(PUBLISHED)
  })

  it("finds no session of another group", async () => {
    const elsewhere = { ...REF, groupId: "other" }

    await expect(change(elsewhere)).rejects.toThrow(NotFoundError)
    expect(world.log).toEqual([])
  })
})

describe("DeleteChampionPhoto (RN-242)", () => {
  it("deletes the file after the commit, and publishes the session", async () => {
    await change()
    world.log = []

    await remove()

    expect(world.key).toBeNull()
    expect(world.log).toEqual(["commit", PUBLISHED, "delete photo-1"])
  })

  it("does nothing without a photo, and publishes nothing", async () => {
    await expect(remove()).resolves.toBeUndefined()

    expect(world.log).toEqual(["commit"])
  })

  it("keeps the file when the change fails", async () => {
    await change()
    world.commit = "fails"

    await expect(remove()).rejects.toThrow("commit failed")
    expect([...world.files.keys()]).toEqual([world.key])
  })

  it("refuses a session that is not closed, and one of another group", async () => {
    await expect(remove({ ...REF, groupId: "other" })).rejects.toThrow(
      NotFoundError
    )
    world.status = "in_progress"
    await expect(remove()).rejects.toThrow(SessionNotClosedError)
  })
})

describe("ReadChampionPhoto (RN-242)", () => {
  it("reads the photo of the session", async () => {
    await change()

    await expect(read()).resolves.toEqual(PHOTO)
  })

  it("answers 404 without a photo, without its file and from another group", async () => {
    await expect(read()).rejects.toThrow(NotFoundError)
    await change()
    await expect(read({ ...REF, groupId: "other" })).rejects.toThrow(
      NotFoundError
    )
    world.files.clear()
    await expect(read()).rejects.toThrow(NotFoundError)
  })
})
