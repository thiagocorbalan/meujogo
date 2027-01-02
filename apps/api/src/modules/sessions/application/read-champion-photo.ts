import { NotFoundError } from "../../../kernel/domain-error.js"
import type { PrivateImageStore } from "../../../kernel/private-image-store.js"
import type { ChampionPhotoReader } from "./ports/champion-photo-store.js"
import type { SessionRef } from "./session-ref.js"

export class ReadChampionPhoto {
  constructor(
    private readonly photos: ChampionPhotoReader,
    private readonly images: Pick<PrivateImageStore, "read">
  ) {}

  async execute(ref: SessionRef): Promise<Uint8Array> {
    const key = await this.photos.findPhotoKey(ref)
    const content = key && (await this.images.read(key))
    if (!content) throw new NotFoundError()
    return content
  }
}
