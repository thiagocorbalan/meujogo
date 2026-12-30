import { describe, expect, it } from "vitest"
import { NotFoundError } from "../../../kernel/domain-error.js"
import { PlayerHasHistoryError } from "../domain/player-errors.js"
import { DeletePlayer } from "./delete-player.js"

const ref = { groupId: "group_1", playerId: "player_1" }

function deleting(answer: () => Promise<{ avatarKey: string | null } | null>) {
  const deletedImages: string[] = []
  const images = {
    delete: async (key: string) => {
      deletedImages.push(key)
    },
  }
  const run = new DeletePlayer({ delete: answer }, images, {
    playersChanged: () => {},
  }).execute(ref)
  return { deletedImages, run }
}

describe("DeletePlayer (RN-004)", () => {
  it("deletes the photo along with the player", async () => {
    const { deletedImages, run } = deleting(async () => ({
      avatarKey: "a.webp",
    }))

    await run
    expect(deletedImages).toEqual(["a.webp"])
  })

  it("has no photo to delete when there was none", async () => {
    const { deletedImages, run } = deleting(async () => ({ avatarKey: null }))

    await run
    expect(deletedImages).toEqual([])
  })

  it("answers not found when the group has no such player", async () => {
    await expect(deleting(async () => null).run).rejects.toBeInstanceOf(
      NotFoundError
    )
  })

  it("keeps the photo of a player with history", async () => {
    const { deletedImages, run } = deleting(() =>
      Promise.reject(new PlayerHasHistoryError())
    )

    await expect(run).rejects.toBeInstanceOf(PlayerHasHistoryError)
    expect(deletedImages).toEqual([])
  })
})
