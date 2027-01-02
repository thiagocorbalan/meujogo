import { NotFoundError } from "../../../kernel/domain-error.js"
import type { LiveUpdates } from "../../../kernel/live-updates.js"
import type { PrivateImageStore } from "../../../kernel/private-image-store.js"
import { requireClosed } from "../domain/closing.js"
import type { SessionFinder } from "./ports/session-finder.js"
import type { ReplaceChampionPhoto } from "./replace-champion-photo.js"
import type { SessionRef } from "./session-ref.js"

interface NewChampionPhoto extends SessionRef {
  readonly content: Uint8Array
}

export class ChangeChampionPhoto {
  constructor(
    private readonly sessions: SessionFinder,
    private readonly images: PrivateImageStore,
    private readonly replacePhoto: Pick<ReplaceChampionPhoto, "execute">,
    private readonly updates: LiveUpdates
  ) {}

  /** Answers the key of the new photo. */
  async execute({ content, ...ref }: NewChampionPhoto): Promise<string> {
    // Before the image, which is expensive to remake, and again with the lock.
    const session = await this.sessions.find(ref)
    if (!session) throw new NotFoundError()
    requireClosed(session)
    const key = await this.images.save(content)
    const previousKey = await this.replace(ref, key)
    this.updates.publish({ ...ref, changes: ["session"] })
    if (previousKey) await this.images.delete(previousKey)
    return key
  }

  private async replace(ref: SessionRef, key: string): Promise<string | null> {
    try {
      return await this.replacePhoto.execute(ref, key)
    } catch (error) {
      await this.images.delete(key)
      throw error
    }
  }
}
