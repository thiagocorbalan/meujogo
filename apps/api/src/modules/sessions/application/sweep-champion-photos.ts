import type { PrivateImageStore } from "../../../kernel/private-image-store.js"
import type { ChampionPhotoKeys } from "./ports/champion-photo-store.js"

/** More than any change takes between saving the file and committing its key. */
const MIN_AGE_MS = 60 * 60 * 1000

export interface Sweep {
  readonly deleted: number
  /** Left alone: this database does not know their sessions, and another one may. */
  readonly unknown: number
}

/** Deletes the files that a failure left behind: their session exists and has another photo, or none. */
export class SweepChampionPhotos {
  constructor(
    private readonly images: Pick<
      PrivateImageStore,
      "listSavedBefore" | "delete"
    >,
    private readonly photos: ChampionPhotoKeys,
    private readonly now: () => Date
  ) {}

  async execute(): Promise<Sweep> {
    const limit = new Date(this.now().getTime() - MIN_AGE_MS)
    const saved = await this.images.listSavedBefore(limit)
    const sweep = { deleted: 0, unknown: 0 }
    if (saved.length === 0) return sweep
    // After the files: a key committed in between is already here.
    const inUse = new Set(await this.photos.listKeysInUse())
    for (const { key, ownerId } of saved.filter(({ key }) => !inUse.has(key))) {
      const current = await this.photos.findKeyOf(ownerId)
      if (current === undefined) sweep.unknown += 1
      else if (current !== key && (await this.images.delete(key))) {
        sweep.deleted += 1
      }
    }
    return sweep
  }
}
