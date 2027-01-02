import type { PrivateImageStore } from "../../../kernel/private-image-store.js"
import type { ChampionPhotoKeys } from "./ports/champion-photo-store.js"

/** More than any change takes between saving the file and committing its key. */
const MIN_AGE_MS = 60 * 60 * 1000

/** Deletes the files that a failure left behind, and that no session has. */
export class SweepChampionPhotos {
  constructor(
    private readonly images: Pick<
      PrivateImageStore,
      "listSavedBefore" | "delete"
    >,
    private readonly photos: ChampionPhotoKeys,
    private readonly now: () => Date
  ) {}

  /** Answers how many it deleted. */
  async execute(): Promise<number> {
    const limit = new Date(this.now().getTime() - MIN_AGE_MS)
    const saved = await this.images.listSavedBefore(limit)
    if (saved.length === 0) return 0
    // After the files: a key committed in between is already here.
    const inUse = new Set(await this.photos.listKeysInUse())
    let deleted = 0
    for (const key of saved.filter((file) => !inUse.has(file))) {
      if (await this.photos.isInUse(key)) continue
      if (await this.images.delete(key)) deleted += 1
    }
    return deleted
  }
}
