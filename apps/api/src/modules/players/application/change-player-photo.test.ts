import { describe, expect, it } from "vitest"
import { ForbiddenError, NotFoundError } from "../../../kernel/domain-error.js"
import type { GroupRole } from "../../../kernel/group-role.js"
import { InvalidImageError } from "../../../kernel/image-errors.js"
import { PlayerRemovedError } from "../domain/player-errors.js"
import { newPlayer, type Player } from "../domain/player.js"
import { ChangePlayerPhoto } from "./change-player-photo.js"
import type { PlayerRef } from "./ports/player-repository.js"

const player = { groupId: "group_1", playerId: "player_1" }
const ana: Player = {
  ...newPlayer({ name: "Ana" }, { initialElo: 1200, now: new Date() }),
  id: "player_1",
  userId: "ana",
  avatarKey: "old.webp",
  removedAt: null,
}
const content = new Uint8Array([1])

class FakeImages {
  readonly saved = new Set<string>(["old.webp"])
  private count = 0

  async save() {
    const key = `new-${(this.count += 1)}.webp`
    this.saved.add(key)
    return key
  }

  async delete(key: string) {
    this.saved.delete(key)
  }

  urlOf(key: string) {
    return `https://api/uploads/${key}`
  }
}

class FakePlayers {
  avatarKey: string | null = "old.webp"
  player = ana

  async find(ref: PlayerRef) {
    const isPlayer =
      ref.groupId === player.groupId && ref.playerId === player.playerId
    return isPlayer ? this.player : null
  }

  async replaceAvatar(_ref: PlayerRef, avatarKey: string) {
    const previousKey = this.avatarKey
    this.avatarKey = avatarKey
    return { previousKey } as { previousKey: string | null } | null
  }
}

function setup() {
  const players = new FakePlayers()
  const images = new FakeImages()
  const change = (
    overrides: Partial<PlayerRef & { userId: string; role: GroupRole }> = {}
  ) =>
    new ChangePlayerPhoto(players, images, {
      playersChanged: () => {},
    }).execute({
      ...player,
      userId: "bia",
      role: "admin",
      content,
      ...overrides,
    })
  return { players, images, change }
}

describe("ChangePlayerPhoto (RN-240)", () => {
  it("changes the photo and deletes the old one", async () => {
    const { players, images, change } = setup()

    await expect(change()).resolves.toBe("https://api/uploads/new-1.webp")

    expect(players.avatarKey).toBe("new-1.webp")
    expect([...images.saved]).toEqual(["new-1.webp"])
  })

  it("has nothing to delete on the first photo", async () => {
    const { players, images, change } = setup()
    players.avatarKey = null

    await change()

    expect([...images.saved]).toEqual(["old.webp", "new-1.webp"])
  })

  it.each(["player", "moderator"] as const)(
    "lets a %s change only their own",
    async (role) => {
      const { images, change } = setup()

      await expect(change({ role, userId: "bia" })).rejects.toBeInstanceOf(
        ForbiddenError
      )
      expect([...images.saved]).toEqual(["old.webp"])
      await expect(change({ role, userId: "ana" })).resolves.toContain("new-1")
    }
  )

  it.each(["admin", "player"] as const)(
    "answers not found to a %s when the player is of another group",
    async (role) => {
      const { images, change } = setup()

      await expect(change({ role, groupId: "group_2" })).rejects.toBeInstanceOf(
        NotFoundError
      )
      expect([...images.saved]).toEqual(["old.webp"])
    }
  )

  it("keeps the old photo when the new one is not an image", async () => {
    const { players, images, change } = setup()
    images.save = () => Promise.reject(new InvalidImageError())

    await expect(change()).rejects.toBeInstanceOf(InvalidImageError)
    expect(players.avatarKey).toBe("old.webp")
    expect([...images.saved]).toEqual(["old.webp"])
  })

  it("deletes the new file when the database fails", async () => {
    const { players, images, change } = setup()
    players.replaceAvatar = () => Promise.reject(new Error("boom"))

    await expect(change()).rejects.toThrow("boom")
    expect([...images.saved]).toEqual(["old.webp"])
  })

  it("stores no file for a removed player (RN-236)", async () => {
    const { players, images, change } = setup()
    players.player = { ...ana, userId: null, removedAt: new Date() }
    let stored = 0
    images.save = async () => `new-${(stored += 1)}.webp`

    await expect(change()).rejects.toBeInstanceOf(PlayerRemovedError)
    expect(stored).toBe(0)
  })

  it("deletes the new file when the account is deleted meanwhile (RN-235)", async () => {
    const { players, images, change } = setup()
    players.replaceAvatar = () => Promise.reject(new PlayerRemovedError())

    await expect(change({ role: "player", userId: "ana" })).rejects.toThrow(
      PlayerRemovedError
    )
    expect([...images.saved]).toEqual(["old.webp"])
  })

  it("deletes the new file when the player is deleted meanwhile", async () => {
    const { players, images, change } = setup()
    players.replaceAvatar = async () => null

    await expect(change()).rejects.toBeInstanceOf(NotFoundError)
    expect([...images.saved]).toEqual(["old.webp"])
  })
})
