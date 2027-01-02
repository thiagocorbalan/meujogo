import type { LiveUpdates } from "../../../kernel/live-updates.js"
import type { PrivateImageStore } from "../../../kernel/private-image-store.js"
import type { ReplaceChampionPhoto } from "./replace-champion-photo.js"
import type { SessionRef } from "./session-ref.js"

export class DeleteChampionPhoto {
  constructor(
    private readonly images: Pick<PrivateImageStore, "delete">,
    private readonly replacePhoto: Pick<ReplaceChampionPhoto, "execute">,
    private readonly updates: LiveUpdates
  ) {}

  /** Without a photo, there is nothing to do. */
  async execute(ref: SessionRef): Promise<void> {
    const previousKey = await this.replacePhoto.execute(ref, null)
    if (!previousKey) return
    this.updates.publish({ ...ref, changes: ["session"] })
    await this.images.delete(previousKey)
  }
}
